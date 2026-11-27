<?php

namespace App\Services\Finance;

use App\Models\Budget;
use App\Models\FinanceAccount;
use App\Models\Transaction;
use Illuminate\Support\Facades\DB;

class RecordTransaction
{
    public function record(int $userId, array $data, ?string $commandId = null): Transaction
    {
        return DB::transaction(function () use ($userId, $data, $commandId) {
            $accounts = FinanceAccount::where('user_id', $userId);
            if ($commandId !== null) {
                $accounts->where('is_active', true)->where('currency', 'IDR');
            }
            $account = $accounts->lockForUpdate()->findOrFail($data['finance_account_id']);

            if ($commandId !== null) {
                $existing = Transaction::where('user_id', $userId)->where('voice_command_id', $commandId)->first();
                if ($existing) {
                    return $existing;
                }
            }

            $transaction = new Transaction($data);
            $transaction->user_id = $userId;
            $transaction->fee ??= 0;
            if ($commandId !== null) {
                $transaction->voice_command_id = $commandId;
            }
            $transaction->save();
            $transaction->setRelation('account', $account);
            $transaction->processBalance();

            if ($transaction->type === 'expense' && filled($transaction->category)) {
                Budget::where('user_id', $userId)->active()->where('category', $transaction->category)
                    ->get()->each(fn (Budget $budget) => $budget->syncSpent());
            }
            return $transaction;
        }, 3);
    }
}
