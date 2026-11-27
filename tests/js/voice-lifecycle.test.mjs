import test from 'node:test';
import assert from 'node:assert/strict';

test('EI filters its own speech and accepts a voice interruption', async () => {
    const elements = new Map();
    function element(key) {
        if (!elements.has(key)) elements.set(key, {
            hidden: key === '#voice-panel', checked: false, dataset: {}, textContent: '',
            classList: { add() {}, remove() {} }, style: { removeProperty() {} },
            setAttribute() {}, querySelector() { return { className: '' }; }, addEventListener() {}, focus() {},
        });
        return elements.get(key);
    }
    const root = element('root');
    root.dataset = { user: '1' };
    root.querySelector = element;
    let currentRecognition;
    let lastUtterance;
    let cancellations = 0;
    globalThis.window = {
        isSecureContext: true,
        addEventListener() {},
        SpeechRecognition: class {
            start() { currentRecognition = this; this.onstart?.(); }
            abort() { if (currentRecognition === this) currentRecognition = null; this.onend?.(); }
        },
        SpeechSynthesisUtterance: class {},
        speechSynthesis: {
            getVoices: () => [], addEventListener() {},
            speak(utterance) { lastUtterance = utterance; utterance.onstart?.(); },
            cancel() { cancellations++; },
        },
    };
    globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    globalThis.document = { hidden: false, getElementById: () => null, addEventListener() {} };
    globalThis.cancelAnimationFrame = () => {};
    globalThis.sessionStorage = { getItem: () => null };
    const { mountAssistant } = await import('../../public/js/voice/assistant.js');
    mountAssistant(root);

    const opening = element('[data-action="mic"]').onclick();
    assert.ok(currentRecognition);
    assert.match(lastUtterance.text, /Halo/);
    const echoed = [{ transcript: 'Halo saya EI' }];
    echoed.isFinal = true;
    currentRecognition.onresult({ resultIndex: 0, results: [echoed] });
    assert.equal(cancellations, 0);
    const interruption = [{ transcript: 'tes suara' }];
    interruption.isFinal = true;
    currentRecognition.onresult({ resultIndex: 0, results: [interruption] });
    await opening;
    assert.equal(cancellations, 1);
    assert.ok(currentRecognition);
    assert.equal(currentRecognition.maxAlternatives, 5);
    element('[data-action="close"]').onclick();
});
