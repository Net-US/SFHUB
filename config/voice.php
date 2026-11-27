<?php

return [
    'ollama' => [
        'enabled' => env('VOICE_OLLAMA_ENABLED', true),
        'url' => rtrim(env('OLLAMA_URL', 'http://127.0.0.1:11434'), '/'),
        // qwen2.5-coder:7b is already installed locally; use a smaller model by
        // setting OLLAMA_MODEL=qwen2.5:3b after its optional download completes.
        'model' => env('OLLAMA_MODEL', 'qwen2.5-coder:7b'),
        // Voice feels broken when a local model blocks too long; rules take over.
        'timeout' => (int) env('OLLAMA_TIMEOUT', 7),
    ],
];
