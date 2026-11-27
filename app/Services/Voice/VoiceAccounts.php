<?php

namespace App\Services\Voice;

use App\Models\FinanceAccount;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class VoiceAccounts
{
    public function forAssistant(User $user): Collection
    {
        return $this->accounts($user)->where('currency', 'IDR')->get(['id', 'name', 'type', 'currency', 'balance']);
    }

    private function accounts(User $user)
    {
        return FinanceAccount::where('user_id', $user->id)->where('is_active', true)
            ->orderByRaw("CASE WHEN type = 'cash' THEN 0 WHEN type = 'bank' THEN 1 WHEN type IN ('e-wallet', 'ewallet') THEN 2 WHEN type = 'investment' THEN 3 ELSE 4 END")
            ->orderBy('name')->orderBy('id');
    }

    private function matches(Collection $accounts, string $name): Collection
    {
        $name = Str::lower(Str::squish($name));
        if ($name === '') {
            return collect();
        }
        $exact = $accounts->filter(fn ($a) => Str::lower(Str::squish($a->name)) === $name);
        if ($exact->isNotEmpty()) {
            return $exact;
        }
        $compact = preg_replace('/[^\pL\pN]/u', '', $name);
        if ($compact !== '') {
            $normalized = $accounts->filter(fn ($account) =>
                preg_replace('/[^\pL\pN]/u', '', Str::lower($account->name)) === $compact);
            if ($normalized->isNotEmpty()) {
                return $normalized;
            }
        }
        if (in_array($name, ['cash', 'kas', 'tunai', 'uang tunai'], true)) {
            return $accounts->where('type', 'cash');
        }
        $partial = $accounts->filter(fn ($a) => preg_match('/(?<![\pL\pN])'.preg_quote($name, '/').'(?![\pL\pN])/iu', $a->name));
        if ($partial->isNotEmpty()) {
            return $partial;
        }

        $words = collect(preg_split('/[^\pL\pN]+/u', $name, -1, PREG_SPLIT_NO_EMPTY))
            ->reject(fn ($word) => in_array($word, ['bank', 'bang', 'rekening', 'akun', 'saldo', 'di', 'saya'], true));
        if ($words->isEmpty()) {
            return collect();
        }
        $scores = $accounts->mapWithKeys(function ($account) use ($words) {
            $tokens = preg_split('/[^\pL\pN]+/u', Str::lower($account->name), -1, PREG_SPLIT_NO_EMPTY);
            $score = 0;
            foreach ($words as $word) {
                $best = 0;
                foreach ($tokens as $token) {
                    $length = max(mb_strlen($word), mb_strlen($token));
                    if ($length < 3) {
                        $similarity = $word === $token ? 1 : 0;
                    } else {
                        $similarity = 1 - levenshtein($word, $token) / $length;
                    }
                    $best = max($best, $similarity);
                }
                if ($best < 0.8) {
                    return [$account->id => 0];
                }
                $score += $best;
            }
            return [$account->id => $score / $words->count()];
        });
        $best = $scores->max();
        return $best >= 0.8
            ? $accounts->filter(fn ($account) => $scores[$account->id] >= $best - 0.05)
            : collect();
    }

    public function choose(User $user, array $args): FinanceAccount|array
    {
        $accounts = $this->accounts($user)->where('currency', 'IDR')->get();
        $matches = isset($args['account_id']) ? $accounts->where('id', $args['account_id'])
            : $this->matches($accounts, $args['account'] ?? '');
        if ($matches->count() === 1) {
            return $matches->first();
        }
        $choices = $matches->isEmpty() ? $accounts : $matches;
        return [
            'status' => 'choose_account',
            'message' => $choices->isEmpty() ? 'Tambahkan akun IDR aktif di Keuangan terlebih dahulu.'
                : 'Akun mana yang ingin digunakan?',
            'accounts' => $choices->map(fn ($a) => ['id' => $a->id, 'label' => "{$a->name} · {$a->getTypeLabel()} (#{$a->id})"])->values(),
        ];
    }

    public function balances(User $user, array $names, bool $details): array
    {
        $accounts = $this->accounts($user)->get(['id', 'name', 'type', 'currency', 'balance']);
        if ($accounts->isEmpty()) {
            return ['status' => 'answer', 'message' => 'Anda belum memiliki akun keuangan aktif.'];
        }
        $selected = collect();
        foreach ($names as $name) {
            $matches = $this->matches($accounts, $name);
            if ($matches->isEmpty()) {
                return ['status' => 'answer', 'message' => "Saya belum menemukan akun {$name}. Coba sebutkan nama akun, misalnya ".$accounts->first()->name.'.'];
            }
            if ($matches->count() > 1 && !in_array(Str::lower($name), ['cash', 'kas', 'tunai', 'uang tunai'], true)) {
                return ['status' => 'answer', 'message' => "Nama {$name} cocok dengan beberapa akun: ".$matches->pluck('name')->implode(', ').'. Sebutkan nama akun yang lebih lengkap.'];
            }
            $selected = $selected->concat($matches);
        }
        $selected = $names ? $selected->unique('id')->values() : $accounts;
        $lines = [];
        if ($details || $names) {
            foreach ($selected as $account) {
                $lines[] = $account->name.' '.self::money($account->balance, $account->currency).'.';
            }
        }
        foreach ($selected->groupBy('currency') as $currency => $items) {
            $lines[] = ($names ? 'Jumlah saldo' : 'Total aset keuangan').' '.self::money($items->sum('balance'), $currency).'.';
        }
        return ['status' => 'answer', 'message' => implode("\n", $lines)];
    }

    public static function money($value, string $currency = 'IDR'): string
    {
        $decimals = round((float) $value, 2) == round((float) $value) ? 0 : 2;
        return ($currency === 'IDR' ? 'Rp' : $currency.' ').number_format($value, $decimals, ',', '.');
    }

    public function changeBalance(User $user, array $draft): array
    {
        return DB::transaction(function () use ($user, $draft) {
            $account = $this->accounts($user)->where('currency', 'IDR')->lockForUpdate()->findOrFail($draft['account_id']);
            if ((string) $account->balance !== $draft['previous']) {
                return ['status' => 'stale', 'message' => 'Saldo berubah sejak pratinjau. Sebutkan ulang perubahan agar saya bisa membacakan saldo terbaru.'];
            }
            $account->update(['balance' => $draft['amount']]);
            return ['status' => 'balance_updated', 'message' => 'Saldo '.$account->name.' sekarang '.self::money($account->balance).'.'];
        });
    }
}
