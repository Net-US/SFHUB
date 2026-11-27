<?php

namespace App\Services\Voice;

use App\Models\FinanceAccount;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class VoiceAccounts
{
    private function accounts(User $user)
    {
        return FinanceAccount::where('user_id', $user->id)->where('is_active', true)->orderBy('name');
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
        if (in_array($name, ['cash', 'kas', 'tunai', 'uang tunai'], true)) {
            return $accounts->where('type', 'cash');
        }
        return $accounts->filter(fn ($a) => preg_match('/(?<![\pL\pN])'.preg_quote($name, '/').'(?![\pL\pN])/iu', $a->name));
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
                : 'Akun mana yang dimaksud? Pilih di layar atau sebutkan namanya. Pilihannya antara lain '. $choices->take(4)->pluck('name')->implode(', ').'.',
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
