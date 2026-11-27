<?php

namespace Tests\Feature;

use App\Models\Budget;
use App\Models\FinanceAccount;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class VoiceCommandTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private FinanceAccount $account;

    protected function setUp(): void
    {
        parent::setUp();
        $this->user = User::factory()->create();
        $this->account = FinanceAccount::factory()->create(['user_id' => $this->user->id, 'name' => 'Tunai', 'type' => 'cash', 'balance' => 100000]);
    }

    private function preview(array $changes = [])
    {
        return $this->postJson(route('voice.preview'), ['intent' => 'finance.record', 'args' => array_merge([
            'type' => 'expense', 'amount' => 25000, 'account' => 'tunai', 'category' => 'makan', 'description' => 'Makan siang',
        ], $changes)]);
    }

    public function test_preview_then_confirm_updates_balance_and_budget_only_once(): void
    {
        $this->actingAs($this->user);
        $budget = Budget::create(['user_id' => $this->user->id, 'category' => 'Makan', 'amount' => 400000, 'period' => 'monthly']);
        $id = $this->preview()->assertOk()->assertJsonPath('status', 'preview')->json('command_id');
        $this->assertDatabaseCount('transactions', 0);
        $payload = ['command_id' => $id, 'args' => ['amount' => 1]];
        $receipt = $this->postJson(route('voice.confirm'), $payload)->assertOk()->assertJsonPath('status', 'saved')->json('transaction_id');
        $this->postJson(route('voice.confirm'), $payload)->assertOk()->assertJsonPath('transaction_id', $receipt);
        $this->assertDatabaseCount('transactions', 1);
        $this->assertEquals(75000, $this->account->fresh()->balance);
        $this->assertEquals(25000, $budget->fresh()->spent_amount);
        $this->assertSame('Makan siang', Transaction::sole()->description);
    }

    public function test_only_the_owner_can_confirm_and_cancellation_and_expiry_are_final(): void
    {
        $this->preview()->assertUnauthorized();
        $id = $this->actingAs($this->user)->preview()->json('command_id');
        $this->actingAs(User::factory()->create())->postJson(route('voice.confirm'), ['command_id' => $id])->assertGone();
        $this->actingAs($this->user)->postJson(route('voice.cancel'), ['command_id' => $id])->assertJsonPath('status', 'cancelled');
        $this->postJson(route('voice.confirm'), ['command_id' => $id])->assertJsonPath('status', 'cancelled');
        $id = $this->preview()->json('command_id');
        $this->travel(6)->minutes();
        $this->postJson(route('voice.confirm'), ['command_id' => $id])->assertGone();
        $this->assertDatabaseCount('transactions', 0);
    }

    public function test_ambiguous_names_require_selection_and_only_active_owned_idr_accounts_are_offered(): void
    {
        $this->actingAs($this->user);
        FinanceAccount::factory()->create(['user_id' => $this->user->id, 'name' => 'Tunai']);
        FinanceAccount::factory()->create(['user_id' => $this->user->id, 'currency' => 'USD']);
        $foreign = FinanceAccount::factory()->create();
        $this->preview()->assertJsonPath('status', 'choose_account')->assertJsonCount(2, 'accounts');
        $this->preview(['account_id' => $foreign->id])->assertJsonPath('status', 'choose_account');
        $id = $this->preview(['account_id' => $this->account->id])->json('command_id');
        $this->account->update(['is_active' => false]);
        $this->postJson(route('voice.confirm'), ['command_id' => $id])->assertNotFound();
        $this->assertDatabaseCount('transactions', 0);
    }

    public function test_email_is_separately_confirmed_sent_once_and_owned(): void
    {
        $this->actingAs($this->user);
        $id = $this->preview(['type' => 'income'])->json('command_id');
        $this->postJson(route('voice.confirm'), ['command_id' => $id])->assertJsonPath('status', 'saved');
        $this->assertEquals(125000, $this->account->fresh()->balance);
        $email = ['intent' => 'receipt.email', 'args' => ['transaction_id' => Transaction::sole()->id]];
        $id = $this->postJson(route('voice.preview'), $email)->assertOk()->json('command_id');
        $mailer = Mail::mailer('array')->getSymfonyTransport();
        $this->assertCount(0, $mailer->messages());
        foreach ([1, 2] as $attempt) {
            $this->postJson(route('voice.confirm'), ['command_id' => $id])->assertOk()->assertJsonPath('status', 'mail_local');
        }
        $this->assertCount(1, $mailer->messages());
        $message = $mailer->messages()->first()->getOriginalMessage();
        $this->assertSame($this->user->email, $message->getTo()[0]->getAddress());
        $this->assertStringContainsString('Rp25.000', $message->getTextBody());
        $this->actingAs(User::factory()->create())->postJson(route('voice.preview'), $email)->assertNotFound();
    }

    public function test_asks_for_required_title_and_reports_only_owned_active_balances(): void
    {
        $this->actingAs($this->user);
        $this->preview(['description' => ''])->assertUnprocessable()->assertJsonValidationErrors('args.description');
        $this->account->update(['type' => 'cash']);
        FinanceAccount::factory()->create(['user_id' => $this->user->id, 'name' => 'Bank BRI', 'balance' => 50000, 'type' => 'bank']);
        FinanceAccount::factory()->create(['user_id' => $this->user->id, 'name' => 'Dolar', 'balance' => 12, 'currency' => 'USD']);
        FinanceAccount::factory()->create(['user_id' => $this->user->id, 'is_active' => false, 'balance' => 900000]);
        FinanceAccount::factory()->create(['name' => 'Bank BRI', 'balance' => 800000]);
        $query = fn ($names) => $this->postJson(route('voice.preview'), ['intent' => 'finance.balances', 'args' => ['names' => $names, 'details' => true]])->assertOk()->json('message');
        $selected = $query(['cash', 'BRI', 'Tunai']);
        $this->assertStringContainsString('Tunai Rp100.000', $selected);
        $this->assertStringContainsString('Bank BRI Rp50.000', $selected);
        $this->assertStringContainsString('Jumlah saldo Rp150.000', $selected);
        $this->assertStringContainsString('Total aset keuangan USD 12', $query([]));
        $this->assertStringContainsString('Total aset keuangan Rp150.000', $query([]));
        $this->assertStringContainsString('belum menemukan', $query(['Bank Asing']));
    }

    public function test_balance_change_asks_for_account_amount_and_detects_a_stale_balance(): void
    {
        $this->actingAs($this->user);
        $preview = fn ($args) => $this->postJson(route('voice.preview'), ['intent' => 'finance.set_balance', 'args' => $args])->assertOk();
        $preview([])->assertJsonPath('status', 'choose_account');
        $preview(['account' => 'Tunai'])->assertJsonPath('status', 'need_amount')->assertJsonPath('account_id', $this->account->id);
        $id = $preview(['account' => 'Tunai', 'amount' => 0])->json('command_id');
        $this->account->increment('balance', 1000);
        $this->postJson(route('voice.confirm'), ['command_id' => $id])->assertJsonPath('status', 'stale');
        $this->assertEquals(101000, $this->account->fresh()->balance);
        $id = $preview(['account' => 'Tunai', 'amount' => 0])->json('command_id');
        $this->postJson(route('voice.confirm'), ['command_id' => $id])->assertJsonPath('status', 'balance_updated');
        $this->account->increment('balance', 500);
        $this->postJson(route('voice.confirm'), ['command_id' => $id])->assertJsonPath('status', 'balance_updated');
        $this->assertEquals(500, $this->account->fresh()->balance);
        $this->assertDatabaseCount('transactions', 0);
    }

    public function test_similar_account_names_can_be_resolved_without_guessing_between_close_matches(): void
    {
        $this->actingAs($this->user);
        $account = FinanceAccount::factory()->create(['user_id' => $this->user->id, 'name' => 'Bank Jago']);
        $preview = fn ($name) => $this->postJson(route('voice.preview'), [
            'intent' => 'finance.set_balance', 'args' => ['account' => $name],
        ])->assertOk();
        $preview('bang jago')->assertJsonPath('status', 'need_amount')->assertJsonPath('account_id', $account->id);
        $preview('jago')->assertJsonPath('account_id', $account->id);
        FinanceAccount::factory()->create(['user_id' => $this->user->id, 'name' => 'Bank Jagoan']);
        $preview('jag')->assertJsonPath('status', 'choose_account');
    }

    public function test_legacy_wallet_accounts_appear_in_both_dashboards_and_wallet_totals(): void
    {
        $this->actingAs($this->user);
        FinanceAccount::factory()->create(['user_id' => $this->user->id, 'name' => 'Dompet Lama', 'type' => 'ewallet', 'balance' => 3200000]);
        FinanceAccount::factory()->create(['user_id' => $this->user->id, 'name' => 'Dompet Baru', 'type' => 'e-wallet', 'balance' => 100000]);
        $this->get(route('dashboard.assets'))->assertOk()->assertSee('Dompet Lama')->assertSee('Dompet Baru');
        $this->get(route('dashboard.finance'))->assertOk()->assertSee('Dompet Lama')->assertSee('Dompet Baru');
        $this->getJson(route('assets.summary'))->assertOk()->assertJsonPath('accounts.e_wallet', 3300000);
        $this->postJson(route('voice.preview'), ['intent' => 'finance.balances', 'args' => ['details' => true]])
            ->assertOk()->assertSee('Dompet Lama')->assertSee('Dompet Baru')->assertSee('Rp3.400.000');
    }

    public function test_account_names_ignore_separators_and_ambiguous_normalized_names_are_offered(): void
    {
        $this->actingAs($this->user);
        $account = FinanceAccount::factory()->create(['user_id' => $this->user->id, 'name' => 'GoPay', 'type' => 'ewallet', 'balance' => 90000]);
        $command = ['intent' => 'finance.set_balance', 'args' => ['account' => 'go-pay', 'amount' => 40000]];
        $preview = $this->postJson(route('voice.preview'), $command)->assertOk()->assertJsonPath('status', 'preview');
        $this->assertStringContainsString('GoPay', $preview->json('message'));
        $this->assertStringContainsString('Rp40.000', $preview->json('message'));
        $this->assertEquals(90000, $account->fresh()->balance);
        $this->postJson(route('voice.confirm'), ['command_id' => $preview->json('command_id')])->assertJsonPath('status', 'balance_updated');
        $this->assertEquals(40000, $account->fresh()->balance);
        FinanceAccount::factory()->create(['user_id' => $this->user->id, 'name' => 'Go Pay', 'type' => 'e-wallet']);
        $this->postJson(route('voice.preview'), $command)->assertJsonPath('status', 'choose_account')->assertJsonCount(2, 'accounts');
        $list = $this->postJson(route('voice.preview'), ['intent' => 'finance.set_balance', 'args' => []])->json('accounts');
        $this->assertStringStartsWith('Tunai', $list[0]['label']);
    }
}
