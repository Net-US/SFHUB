<?php

namespace App\Services\Voice;

use App\Models\Budget;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Finance\RecordTransaction;
use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;

class VoiceCommandService
{
    private const TTL = 300;

    public function __construct(private RecordTransaction $recorder, private VoiceAccounts $accounts) {}

    public function previewBalance(User $user, array $args): array
    {
        $account = $this->accounts->choose($user, $args);
        if (is_array($account)) {
            return $account;
        }
        if (!isset($args['amount'])) {
            return ['status' => 'need_amount', 'account_id' => $account->id, 'message' => "Saldo baru untuk akun {$account->name} berapa rupiah?"];
        }
        $message = 'Ubah saldo '.$account->name.' dari '.VoiceAccounts::money($account->balance).' menjadi '.VoiceAccounts::money($args['amount']).'?';
        return $this->draft($user, ['intent' => 'finance.set_balance', 'account_id' => $account->id,
            'previous' => (string) $account->balance, 'amount' => $args['amount']], $message);
    }

    public function previewTransaction(User $user, array $args): array
    {
        $account = $this->accounts->choose($user, $args);
        if (is_array($account)) {
            return $account;
        }
        $category = $args['category'] ?? null;
        if ($category && $args['type'] === 'expense') {
            $category = Budget::where('user_id', $user->id)->active()->pluck('category')
                ->first(fn ($value) => Str::lower($value) === Str::lower($category)) ?? $category;
        }
        $date = today()->locale('id');
        $data = [
            'finance_account_id' => $account->id, 'amount' => $args['amount'], 'type' => $args['type'],
            'category' => $category, 'description' => $args['description'], 'transaction_date' => $date->toDateString(),
        ];
        $label = $data['type'] === 'income' ? 'Pemasukan' : 'Pengeluaran';
        $summary = $label.' “'.$data['description'].'”, Rp'.number_format($data['amount'], 0, ',', '.').' pada akun '.$account->name;
        if ($category) {
            $summary .= ', kategori '.$category;
        }
        $summary .= ', tanggal '.$date->translatedFormat('j F Y');
        return $this->draft($user, ['intent' => 'finance.record', 'data' => $data, 'summary' => $summary], $summary.'. Simpan transaksi ini?');
    }

    public function previewEmail(User $user, int $id): array
    {
        $receipt = $this->receipt($user, $id);
        $message = "Kirim bukti transaksi #{$receipt->id} sebesar Rp".number_format($receipt->amount, 0, ',', '.')." ke {$user->email}?";
        return $this->draft($user, ['intent' => 'receipt.email', 'transaction_id' => $id, 'email' => $user->email], $message);
    }

    private function receipt(User $user, int $id): Transaction
    {
        return Transaction::where('user_id', $user->id)->whereNotNull('voice_command_id')->with('account')->findOrFail($id);
    }

    private function draft(User $user, array $draft, string $message): array
    {
        $id = (string) Str::uuid();
        Cache::put("voice:{$user->id}:{$id}", $draft, self::TTL);
        return ['status' => 'preview', 'command_id' => $id, 'message' => $message];
    }

    public function resolve(User $user, string $id, bool $cancel = false): array
    {
        $key = "voice:{$user->id}:{$id}";
        try {
            return Cache::lock($key.':lock', 60)->block(2, function () use ($user, $id, $key, $cancel) {
                $draft = Cache::get($key);
                abort_unless($draft, 410, 'Konfirmasi sudah kedaluwarsa. Ulangi perintahnya.');
                if (isset($draft['result'])) {
                    return $draft['result'];
                }
                if ($cancel) {
                    $result = ['status' => 'cancelled', 'message' => 'Perintah dibatalkan.'];
                } elseif ($draft['intent'] === 'finance.record') {
                    $transaction = $this->recorder->record($user->id, $draft['data'], $id);
                    $result = ['status' => 'saved', 'transaction_id' => $transaction->id, 'message' => $draft['summary'].' berhasil disimpan.'];
                } elseif ($draft['intent'] === 'finance.set_balance') {
                    $result = $this->accounts->changeBalance($user, $draft);
                } else {
                    $result = $this->sendReceipt($user, $draft, $key);
                }
                Cache::put($key, ['result' => $result], self::TTL);
                return $result;
            });
        } catch (LockTimeoutException) {
            abort(409, 'Perintah sedang diproses. Periksa kembali sebentar lagi.');
        }
    }

    private function sendReceipt(User $user, array $draft, string $key): array
    {
        abort_if($user->email !== $draft['email'], 422, 'Alamat email berubah. Minta pratinjau baru.');
        $receipt = $this->receipt($user, $draft['transaction_id']);
        $label = $receipt->type === 'income' ? 'Pemasukan' : 'Pengeluaran';
        $amount = number_format($receipt->amount, 0, ',', '.');
        $body = "Bukti transaksi SFHUB #{$receipt->id}\n{$label}: Rp{$amount}\nAkun: {$receipt->account?->name}\nTanggal: {$receipt->transaction_date->format('d-m-Y')}";
        if ($receipt->category) {
            $body .= "\nKategori: {$receipt->category}";
        }
        if ($receipt->description) {
            $body .= "\nJudul: {$receipt->description}";
        }

        // A transport timeout can occur even after SMTP accepted the message.
        $uncertain = ['status' => 'mail_unknown', 'message' => 'Status pengiriman belum dapat dipastikan. Periksa kotak masuk. Transaksi sudah tersimpan.'];
        Cache::put($key, ['result' => $uncertain], self::TTL);
        try {
            Mail::raw($body, fn ($mail) => $mail->to($user->email)->subject("Bukti transaksi SFHUB #{$receipt->id}"));
        } catch (TransportExceptionInterface $e) {
            report($e);
            return $uncertain;
        }
        $local = in_array(config('mail.mailers.'.config('mail.default').'.transport'), ['log', 'array'], true);
        return $local
            ? ['status' => 'mail_local', 'message' => 'Bukti transaksi diproses oleh mailer lokal. Pengiriman ke kotak masuk memerlukan SMTP.']
            : ['status' => 'mail_accepted', 'message' => 'Layanan email menerima bukti transaksi untuk dikirim.'];
    }
}
