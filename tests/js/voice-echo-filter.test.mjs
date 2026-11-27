import test from 'node:test';
import assert from 'node:assert/strict';
import { resemblesAssistantSpeech } from '../../public/js/voice/echo-filter.js';

test('rejects fragments and minor transcription errors from EI speech', () => {
    assert.equal(resemblesAssistantSpeech('akun mana yang ingin digunakan', 'Akun mana yang ingin digunakan?'), true);
    assert.equal(resemblesAssistantSpeech('mana yang inggin', 'Akun mana yang ingin digunakan?'), true);
    assert.equal(resemblesAssistantSpeech('Halo EI', 'Halo, saya EI.'), false);
});

test('allows a spoken answer during the assistant question', () => {
    assert.equal(resemblesAssistantSpeech('Bank Jago', 'Akun mana yang ingin digunakan?'), false);
    assert.equal(resemblesAssistantSpeech('dua ratus ribu', 'Berapa saldo barunya?'), false);
    assert.equal(resemblesAssistantSpeech('batal', 'Simpan transaksi ini?'), false);
});
