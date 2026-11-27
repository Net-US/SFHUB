// Sample the input level locally. SpeechRecognition still owns the transcript.
export function attachLevelMeter(root) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    let stopped = false, stream, audio, frame;
    function stop() {
        stopped = true;
        cancelAnimationFrame(frame);
        stream?.getTracks().forEach(track => track.stop());
        if (audio && audio.state !== 'closed') audio.close().catch(() => {});
        root.style.removeProperty('--signal');
    }
    if (Audio && navigator.mediaDevices?.getUserMedia) {
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(async input => {
            stream = input;
            if (stopped) { stop(); return; }
            audio = new Audio();
            const analyser = audio.createAnalyser();
            analyser.fftSize = 256;
            audio.createMediaStreamSource(stream).connect(analyser);
            await audio.resume();
            const samples = new Uint8Array(analyser.fftSize);
            function update() {
                if (stopped) return;
                analyser.getByteTimeDomainData(samples);
                let sum = 0;
                for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
                root.style.setProperty('--signal', Math.min(1, 12 * Math.sqrt(sum / samples.length)).toFixed(2));
                frame = requestAnimationFrame(update);
            }
            update();
        }).catch(stop);
    }
    return stop;
}

export function createSpeaker(onStart, onWarning) {
    const engine = window.speechSynthesis;
    let voices = [], cancelCurrent;
    const refresh = () => { voices = engine?.getVoices() || []; };
    refresh();
    engine?.addEventListener?.('voiceschanged', refresh);
    function stop() { cancelCurrent?.(); }
    function speak(message) {
        stop();
        onWarning('');
        if (!engine || !window.SpeechSynthesisUtterance) {
            onWarning('Suara keluaran tidak tersedia di browser ini. Jawaban EI ditampilkan di sini.');
            return Promise.resolve();
        }
        refresh();
        if (engine.paused) engine.resume();
        const normalized = message.replace(/Rp\s*(-?\d+(?:\.\d{3})*)(?:,(\d{2}))?/g, (_, digits, cents) =>
            digits.replaceAll('.', '') + (cents ? ' koma ' + cents.split('').join(' ') : '') + ' rupiah');
        const chunks = normalized.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
        return new Promise(resolve => {
            let index = 0, timer, current;
            const finish = () => {
                clearTimeout(timer);
                if (current) current.onend = current.onerror = current.onstart = null;
                cancelCurrent = null;
                resolve();
            };
            cancelCurrent = () => { finish(); engine.cancel(); };
            function next(fallback = false) {
                clearTimeout(timer);
                if (index >= chunks.length) { finish(); return; }
                const line = current = new SpeechSynthesisUtterance(chunks[index]);
                const voice = fallback ? voices.find(v => v.default) || voices[0] : voices.find(v => /^id(?:[-_]|$)/i.test(v.lang));
                if (voice) line.voice = voice;
                line.lang = fallback ? voice?.lang || navigator.language : 'id-ID';
                line.onstart = () => {
                    clearTimeout(timer);
                    timer = setTimeout(timeout, Math.max(6000, chunks[index].length * 150));
                    onStart();
                };
                line.onend = () => { index++; next(); };
                line.onerror = () => {
                    if (!fallback) { next(true); return; }
                    onWarning('Suara EI belum dapat diputar. Periksa volume atau suara sistem, lalu tekan Putar suara.');
                    finish();
                };
                function timeout() {
                    onWarning('Browser belum menyelesaikan suara EI. Periksa volume, lalu tekan Putar suara.');
                    cancelCurrent?.();
                }
                timer = setTimeout(timeout, 3500);
                try { engine.speak(line); } catch { line.onerror(); }
            }
            next();
        });
    }
    return { speak, stop, get active() { return Boolean(cancelCurrent); } };
}
