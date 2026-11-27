<?php

namespace App\Http\Controllers;

use App\Services\Voice\VoiceCommandService;
use App\Services\Voice\VoiceAccounts;
use App\Services\Voice\OllamaCommandParser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class VoiceCommandController extends Controller
{
    public function __construct(private VoiceCommandService $commands) {}

    public function interpret(Request $request, OllamaCommandParser $parser): JsonResponse
    {
        $data = $request->validate([
            'utterance' => 'required|string|max:300',
            'context' => 'sometimes|array',
            'context.missing' => 'nullable|string|in:amount,account,description',
            'context.intent' => 'nullable|string|max:50',
            'context.args' => 'nullable|array',
            'context.transactionId' => 'nullable|integer|min:1',
        ]);
        $result = $parser->parse($request->user(), $data['utterance'], $data['context'] ?? []);
        return response()->json(['available' => (bool) $result, 'command' => $result]);
    }

    public function preview(Request $request, VoiceAccounts $accounts): JsonResponse
    {
        $intent = $request->validate(['intent' => 'required|in:finance.record,finance.balances,finance.set_balance,receipt.email'])['intent'];
        if ($intent === 'finance.balances') {
            $data = $request->validate(['args.names' => 'sometimes|array|max:30', 'args.names.*' => 'required|string|max:100', 'args.details' => 'sometimes|boolean']);
            return response()->json($accounts->balances($request->user(), $data['args']['names'] ?? [], $data['args']['details'] ?? false));
        }
        if ($intent === 'finance.set_balance') {
            $data = $request->validate([
                'args' => 'present|array:amount,account,account_id', 'args.amount' => 'nullable|integer|min:0|max:9999999999999',
                'args.account' => 'nullable|string|max:100', 'args.account_id' => 'nullable|integer|min:1',
            ]);
            return response()->json($this->commands->previewBalance($request->user(), $data['args']));
        }
        if ($intent === 'receipt.email') {
            $data = $request->validate(['args.transaction_id' => 'required|integer|min:1']);
            return response()->json($this->commands->previewEmail($request->user(), $data['args']['transaction_id']));
        }

        $data = $request->validate([
            'args' => 'required|array:type,amount,account,account_id,category,description',
            'args.type' => 'required|in:income,expense',
            'args.amount' => 'required|integer|min:1|max:9999999999999',
            'args.account' => 'nullable|string|max:100',
            'args.account_id' => 'nullable|integer|min:1',
            'args.category' => 'nullable|string|max:100',
            'args.description' => 'required|string|max:255',
        ]);
        return response()->json($this->commands->previewTransaction($request->user(), $data['args']));
    }

    public function confirm(Request $request): JsonResponse
    {
        $id = $request->validate(['command_id' => 'required|uuid'])['command_id'];
        return response()->json($this->commands->resolve($request->user(), $id));
    }

    public function cancel(Request $request): JsonResponse
    {
        $id = $request->validate(['command_id' => 'required|uuid'])['command_id'];
        return response()->json($this->commands->resolve($request->user(), $id, cancel: true));
    }
}
