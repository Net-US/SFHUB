<?php

namespace App\Services\Voice;

use App\Models\User;
use Illuminate\Support\Facades\Http;
use Throwable;

class OllamaCommandParser
{
    private const INTENTS = ['hello', 'help', 'confirm', 'cancel', 'open', 'finance.balances', 'finance.record', 'finance.set_balance', 'receipt.email', 'unknown'];

    public function __construct(private VoiceAccounts $accounts) {}

    public function parse(User $user, string $utterance, array $context = []): ?array
    {
        if (! config('voice.ollama.enabled')) return null;

        $accountList = $this->accounts->forAssistant($user)->map(fn ($account) => [
            'id' => $account->id, 'name' => $account->name, 'type' => $account->getTypeLabel(),
        ])->values()->all();

        $schema = [
            'type' => 'object', 'additionalProperties' => false,
            'required' => ['intent', 'args'],
            'properties' => [
                'intent' => ['type' => 'string', 'enum' => self::INTENTS],
                'args' => ['type' => 'object'],
            ],
        ];
        $system = <<<'PROMPT'
Anda adalah parser perintah suara EI untuk aplikasi keuangan Indonesia. Balas HANYA JSON sesuai schema.
Tentukan satu intent. Jangan menjawab pengguna, jangan menjalankan tindakan.
Gunakan account_id hanya dari daftar akun. Cocokkan salah dengar wajar: "go-pay"=GoPay, "bang jago"=Bank JAGO. Jika pengguna menyebut pilihan urutan, gunakan nomor daftar pilihan yang diberikan konteks.
Untuk finance.balances gunakan args {names: [nama akun], details: boolean}; array kosong berarti seluruh aset.
Untuk finance.set_balance gunakan {account_id atau account, amount}; amount integer rupiah atau null bila belum disebut.
Untuk finance.record gunakan {type:"income"|"expense", amount, description, account_id atau account, category}; nilai yang tidak diketahui gunakan null.
Untuk open gunakan {target:"keuangan"|"kalender"|"tracker"|"dashboard"|"notifikasi"}. Untuk konfirmasi/batal cukup args {}.
PROMPT;
        try {
            $response = Http::acceptJson()->connectTimeout(2)->timeout(config('voice.ollama.timeout'))
                ->post(config('voice.ollama.url').'/api/chat', [
                    'model' => config('voice.ollama.model'), 'stream' => false, 'format' => $schema,
                    'options' => ['temperature' => 0],
                    'messages' => [
                        ['role' => 'system', 'content' => $system],
                        ['role' => 'user', 'content' => json_encode([
                            'utterance' => $utterance,
                            'accounts' => $accountList,
                            'context' => $context,
                        ], JSON_UNESCAPED_UNICODE)],
                    ],
                ]);
            if (! $response->successful()) return null;
            $parsed = json_decode((string) data_get($response->json(), 'message.content'), true);
            return is_array($parsed) ? $this->sanitize($parsed, $accountList) : null;
        } catch (Throwable $exception) {
            report($exception);
            return null;
        }
    }

    private function sanitize(array $parsed, array $accounts): ?array
    {
        $intent = $parsed['intent'] ?? null;
        if (! in_array($intent, self::INTENTS, true)) return null;
        $args = is_array($parsed['args'] ?? null) ? $parsed['args'] : [];
        if (isset($args['account_id']) && ! collect($accounts)->contains('id', (int) $args['account_id'])) unset($args['account_id']);
        foreach (['amount', 'transaction_id'] as $key) {
            if (isset($args[$key]) && (! is_numeric($args[$key]) || (int) $args[$key] < 0)) unset($args[$key]);
            elseif (isset($args[$key])) $args[$key] = (int) $args[$key];
        }
        foreach (['account', 'description', 'category'] as $key) {
            if (isset($args[$key])) $args[$key] = mb_substr(trim((string) $args[$key]), 0, 255);
        }
        if (isset($args['names'])) {
            $args['names'] = collect((array) $args['names'])
                ->filter(fn ($name) => is_string($name))
                ->map(fn ($name) => mb_substr(trim($name), 0, 100))
                ->filter()
                ->values()
                ->all();
        }
        return ['intent' => $intent, 'args' => $args, 'source' => 'ollama'];
    }
}
