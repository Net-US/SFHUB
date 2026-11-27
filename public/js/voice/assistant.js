import { ruleBasedParser, wakeWord, accountChoice } from './rule-based-parser.js';
import { createSpeaker, attachLevelMeter } from './audio.js';
import { resemblesAssistantSpeech } from './echo-filter.js';

export function mountAssistant(root, parser = ruleBasedParser) {
    const role = name => root.querySelector('[data-role="' + name + '"]');
    const action = name => root.querySelector('[data-action="' + name + '"]');
    const panel = root.querySelector('#voice-panel');
    const input = root.querySelector('input[type=text]');
    const mic = action('mic');
    const standby = role('standby');
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const canListen = Boolean(window.isSecureContext && Recognition);
    const storageKey = 'sfhub.voice.receipt.' + root.dataset.user;
    let transactionId;
    try { transactionId = Number(sessionStorage.getItem(storageKey)) || null; } catch {}
    let recognizer, restartTimer, stopMeter, draft, partial;
    let replyGeneration = 0;
    let recentSpeech = '', echoGuardUntil = 0;
    let busy = false, conversation = false, queuedCommand;
    const help = 'Saya bisa membantu dengan perintah berikut.\nCek saldo: “Berapa cash dan saldo BRI saya?” atau “Rincian aset saya”.\nUbah saldo: “Ubah saldo BRI menjadi 500 ribu”.\nCatat transaksi: “Tambah pengeluaran” atau “Tambah pemasukan”.\nAnda juga bisa mengatakan “Buka kalender”, “Tampilkan notifikasi”, atau “Kirim bukti transaksi ini ke email saya”.';
    const speaker = createSpeaker(() => micStatus('EI sedang berbicara', 'speaking'), text => { role('audio-status').textContent = text; });
    const unavailable = window.isSecureContext
        ? 'Pengenalan suara tidak tersedia di browser ini. Ketik perintah di bawah.'
        : 'Mikrofon memerlukan HTTPS atau localhost. Anda tetap bisa mengetik perintah.';

    function micStatus(text, phase = 'idle') {
        root.dataset.phase = phase;
        role('mic-status').textContent = text;
        const active = phase === 'listening' || phase === 'hearing';
        mic.setAttribute('aria-label', active ? 'Hentikan mikrofon EI' : 'Bicara dengan EI');
        mic.querySelector('i').className = active ? 'fa-solid fa-stop' : 'fa-solid fa-microphone';
    }

    function stopListening() {
        clearTimeout(restartTimer);
        restartTimer = null;
        const previous = recognizer;
        recognizer = null;
        previous?.abort();
        stopMeter?.();
        stopMeter = null;
        micStatus(canListen ? 'Mikrofon mati' : unavailable);
    }

    async function reply(text) {
        role('reply').textContent = text;
        if (panel.hidden || document.hidden) return;
        const generation = ++replyGeneration;
        recentSpeech = text;
        echoGuardUntil = Infinity;
        micStatus('EI berbicara · Anda dapat menyela', 'speaking');
        const speaking = speaker.speak(text);
        if (standby.checked || conversation || draft || partial) {
            startListening(standby.checked ? 'standby' : 'manual');
        }
        await speaking;
        echoGuardUntil = Date.now() + 1000;
        if (generation !== replyGeneration || panel.hidden || document.hidden) return;
        if (standby.checked || conversation || draft || partial) {
            startListening(standby.checked ? 'standby' : 'manual');
        } else {
            micStatus(canListen ? 'Mikrofon mati' : unavailable);
        }
    }

    function startListening(mode) {
        if (!canListen || recognizer || panel.hidden || document.hidden) return;
        clearTimeout(restartTimer);
        restartTimer = null;
        const session = new Recognition();
        recognizer = session;
        session.lang = 'id-ID';
        session.continuous = true;
        session.interimResults = true;
        session.maxAlternatives = 5;
        micStatus('Mengaktifkan mikrofon…');
        const readyText = mode === 'standby' ? 'Siaga · EI mendengarkan' : 'EI mendengarkan…';
        session.onstart = () => {
            if (session !== recognizer) return;
            micStatus(readyText, 'listening');
            stopMeter = attachLevelMeter(root);
        };
        session.onspeechstart = () => { if (recognizer === session) micStatus('Suara terdeteksi', 'hearing'); };
        session.onspeechend = () => { if (recognizer === session) micStatus(readyText, 'listening'); };
        session.onresult = event => {
            if (session !== recognizer) return;
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const result = event.results[i];
                let text = result[0].transcript.trim();
                if ((speaker.active || Date.now() < echoGuardUntil) && resemblesAssistantSpeech(text, recentSpeech)) continue;
                if (!result.isFinal) {
                    role('transcript').textContent = 'Anda · ' + text;
                    micStatus('Suara terdeteksi', 'hearing');
                    continue;
                }
                const alternatives = Array.from(result, item => item.transcript.trim()).filter(Boolean);
                if (draft || partial) {
                    if (alternatives.some(value => /^(?:batal|batalkan|jangan simpan|jangan kirim)[.!?\s]*$/i.test(value))) {
                        text = 'batal';
                    }
                }
                void run(text, true, null, alternatives);
                return;
            }
        };
        session.onnomatch = () => {
            if (session !== recognizer || speaker.active) return;
            role('transcript').textContent = 'Suara terdengar, tetapi kata-katanya belum jelas.';
            void run('perintah tidak dikenali', true);
        };
        session.onerror = event => {
            if (session !== recognizer) return;
            if (['no-speech', 'aborted', 'network'].includes(event.error) && (standby.checked || conversation)) {
                micStatus(event.error === 'network' ? 'Koneksi pengenalan suara terputus, mencoba lagi…' : 'Menunggu suara…');
                return;
            }
            standby.checked = false;
            conversation = false;
            stopListening();
            const messages = {
                'not-allowed': 'Izin mikrofon ditolak. Izinkan mikrofon di pengaturan situs, atau ketik perintah.',
                'audio-capture': 'Mikrofon tidak tersedia. Hubungkan mikrofon atau ketik perintah.',
                'network': 'Pengenalan suara kehilangan koneksi. Coba lagi atau ketik perintah.',
                'no-speech': 'Suara belum terdengar. Tekan mikrofon untuk mencoba lagi.',
            };
            const message = messages[event.error] || 'Pengenalan suara terhenti. Coba lagi atau ketik perintah.';
            micStatus(message);
            if (event.error !== 'no-speech') {
                role('reply').textContent = message;
                speaker.speak(message).then(() => { if (!recognizer && !speaker.active && !busy) micStatus(message); });
            }
        };
        session.onend = () => {
            if (session !== recognizer) return;
            recognizer = null;
            stopMeter?.();
            stopMeter = null;
            micStatus('Sesi dengar selesai. Tekan lingkaran EI untuk bicara lagi.');
            if (standby.checked || conversation) restartTimer = setTimeout(() => startListening(standby.checked ? 'standby' : 'manual'), 800);
        };
        try { session.start(); } catch {
            recognizer = null;
            micStatus('Mikrofon sedang dimulai ulang…');
            if (standby.checked || conversation) restartTimer = setTimeout(() => startListening(standby.checked ? 'standby' : 'manual'), 1000);
        }
    }

    async function post(endpoint, data, timeoutMs = 0) {
        const controller = timeoutMs ? new AbortController() : null;
        const timeout = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        let response;
        try {
            response = await fetch(root.dataset[endpoint], {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json',
                'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]').content },
            signal: controller?.signal,
            body: JSON.stringify(data),
            });
        } finally {
            if (timeout) clearTimeout(timeout);
        }
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
            const errors = {
                401: 'Sesi berakhir. Masuk kembali untuk melanjutkan.',
                419: 'Sesi berakhir. Muat ulang halaman.',
                404: 'Akun atau transaksi sudah tidak tersedia.',
                410: 'Konfirmasi kedaluwarsa. Ulangi perintah.',
                429: 'Terlalu banyak perintah. Tunggu sebentar.',
            };
            if ([404, 410, 419, 401].includes(response.status)) setDraft(null);
            throw new Error(errors[response.status] || (response.status < 500 && body.message) || 'Server belum memberi hasil. Coba periksa kembali.');
        }
        return body;
    }

    function setDraft(value) {
        draft = value;
        role('decision').hidden = !value;
        action('confirm').textContent = value?.intent === 'receipt.email' ? 'Kirim email' : 'Simpan';
    }

    async function resolveDraft(cancel) {
        if (!draft) {
            if (partial && !cancel) {
                const labels = { amount: 'nominal', account: 'nama akun', description: 'judul transaksi' };
                return reply('Sebelum menyimpan, sebutkan ' + labels[partial.missing] + ' terlebih dahulu.');
            }
            partial = null;
            role('accounts').replaceChildren();
            return reply(cancel ? 'Perintah dibatalkan.' : 'Belum ada perintah untuk dikonfirmasi.');
        }
        const result = await post(cancel ? 'cancel' : 'confirm', { command_id: draft.id });
        setDraft(null);
        if (result.status === 'saved' || result.status === 'balance_updated') role('finance-link').hidden = false;
        if (result.status === 'saved') {
            transactionId = result.transaction_id;
            try { sessionStorage.setItem(storageKey, String(transactionId)); } catch {}
        }
        return reply(result.message);
    }

    async function preview(command) {
        role('accounts').replaceChildren();
        if (command.intent === 'finance.record' && !command.args.amount) {
            partial = { missing: 'amount', ...command };
            return reply('Berapa nominalnya dalam rupiah? Misalnya “dua puluh lima ribu”.');
        }
        if (command.intent === 'finance.record' && !command.args.description) {
            partial = { missing: 'description', ...command };
            return reply(command.args.type === 'expense' ? 'Apa nama pengeluarannya? Misalnya “makan siang”.' : 'Apa judul pemasukannya? Misalnya “gaji proyek”.');
        }
        if (command.intent === 'receipt.email' && !command.args.transaction_id) {
            return reply('Catat transaksi melalui asisten terlebih dahulu.');
        }
        const result = await post('preview', command);
        if (result.status === 'answer') {
            partial = null;
        } else if (result.status === 'need_amount') {
            partial = { ...command, missing: 'amount', args: { ...command.args, account_id: result.account_id } };
        } else if (result.status === 'choose_account') {
            partial = result.accounts.length ? { missing: 'account', ...command, accounts: result.accounts } : null;
            for (const [index, account] of result.accounts.entries()) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'block w-full rounded-lg border p-2 text-left text-sm';
                button.textContent = (index + 1) + '. ' + account.label;
                button.onclick = () => run(account.label, false, {
                    intent: command.intent, args: { ...command.args, account_id: account.id },
                });
                role('accounts').append(button);
            }
        } else {
            partial = null;
            setDraft({ id: result.command_id, intent: command.intent });
        }
        await reply(result.message);
    }

    async function interpretWithOllama(text) {
        try {
            const context = { ...partial, transactionId };
            delete context.accounts;
            const result = await post('interpret', { utterance: text, context }, 4500);
            return result.available ? result.command : null;
        } catch {
            // The assistant must remain usable even while a local model is cold
            // or overloaded. The rule parser below will still answer.
            return null;
        }
    }

    async function run(text, fromMic = false, selection = null, alternatives = []) {
        if (!text.trim()) return;
        if (busy) {
            queuedCommand = { text, fromMic, selection, alternatives };
            speaker.stop();
            return;
        }
        busy = true;
        speaker.stop();
        role('transcript').textContent = 'Anda · ' + text;
        micStatus('EI memproses perintah…');
        try {
            if (!selection && partial?.missing === 'account' && partial.accounts) {
                const choice = accountChoice(text, partial.accounts.length);
                if (choice?.invalid) {
                    await reply('Nomor pilihan tidak tersedia atau kurang jelas. Sebutkan satu nomor di daftar.');
                    return;
                }
                if (choice) {
                    selection = { intent: partial.intent, args: { ...partial.args, account_id: partial.accounts[choice.index].id } };
                }
            }
            const deterministic = selection ? null : await parser.parse(text, { ...partial, transactionId });
            // Confirmation must never queue behind a local LLM response. It is
            // intentionally rule-based, exact, and still validated server-side.
            const directIntents = ['confirm', 'cancel', 'hello', 'help', 'open'];
            const isContextReply = Boolean(partial && deterministic.intent !== 'unknown');
            let command = selection || (directIntents.includes(deterministic.intent) || isContextReply ? deterministic : null)
                || await interpretWithOllama(text) || deterministic;
            if (command.intent === 'unknown' && !draft && !partial) {
                for (const alternative of alternatives.slice(1)) {
                    const candidate = await parser.parse(alternative, { transactionId });
                    if (['open', 'help', 'finance.balances', 'finance.record', 'finance.set_balance'].includes(candidate.intent)) {
                        command = candidate;
                        text = alternative;
                        role('transcript').textContent = 'Anda · ' + text;
                        break;
                    }
                }
            }
            if (command.intent === 'hello' || command.intent === 'help') {
                await reply(command.intent === 'help' ? help : fromMic ? 'Ya, saya mendengar Anda. Silakan lanjutkan.' : 'Halo, saya EI. Saya bisa membantu mengecek saldo atau mencatat transaksi.');
            } else if (command.intent === 'cancel' || command.intent === 'confirm') {
                await resolveDraft(command.intent === 'cancel');
            } else if (draft) {
                await reply('Konfirmasi atau batalkan pratinjau yang sedang terbuka.');
            } else if (command.intent === 'open') {
                partial = null;
                role('accounts').replaceChildren();
                const target = command.args.target;
                if (target === 'notifikasi') {
                    if (document.getElementById('notif-panel')?.classList.contains('hidden')) document.getElementById('notif-btn')?.click();
                    await reply('Panel notifikasi terbuka.');
                } else {
                    const routes = { keuangan: 'keuangan', kalender: 'kalender', tracker: 'tracker', dasbor: 'dashboard', dashboard: 'dashboard' };
                    if (Object.hasOwn(routes, target)) {
                        window.location.assign(root.dataset[routes[target]]);
                    }
                }
            } else if (['finance.record', 'finance.balances', 'finance.set_balance', 'receipt.email'].includes(command.intent)) {
                await preview(command);
            } else {
                await reply('Saya belum paham. Coba ulangi, atau tanya apa yang bisa saya lakukan.');
            }
        } catch (error) {
            await reply(error instanceof TypeError ? 'Koneksi terputus. Periksa koneksi lalu coba kembali.' : error.message);
        } finally {
            busy = false;
            if (queuedCommand) {
                const next = queuedCommand;
                queuedCommand = null;
                void run(next.text, next.fromMic, next.selection, next.alternatives);
                return;
            }
            if (!speaker.active && !restartTimer && (standby.checked || conversation || (fromMic && (draft || partial)))) {
                startListening(standby.checked ? 'standby' : 'manual');
            }
        }
    }

    function closePanel() {
        standby.checked = false;
        conversation = false;
        queuedCommand = null;
        replyGeneration++;
        panel.hidden = true;
        root.classList.remove('ei-open');
        mic.setAttribute('aria-expanded', 'false');
        stopListening();
        speaker.stop();
        mic.focus();
    }
    mic.onclick = async () => {
        const opening = panel.hidden;
        panel.hidden = false;
        root.classList.add('ei-open');
        mic.setAttribute('aria-expanded', 'true');
        if (speaker.active) {
            replyGeneration++;
            speaker.stop();
            conversation = true;
            startListening(standby.checked ? 'standby' : 'manual');
        } else if (recognizer) {
            standby.checked = false;
            conversation = false;
            stopListening();
        } else {
            conversation = canListen;
            if (opening) {
                await reply('Halo, saya EI. Silakan bicara atau tanya apa yang bisa saya lakukan.');
                if (!canListen && !panel.hidden) input.focus();
                return;
            } else {
                speaker.stop();
            }
            if (standby.checked) startListening('standby');
            else if (conversation) startListening('manual');
            else if (!panel.hidden) input.focus();
        }
    };
    action('talk').onclick = () => mic.click();
    action('help').onclick = () => run('Contoh perintah');
    action('replay').onclick = async () => {
        await reply(role('reply').textContent);
    };
    standby.disabled = !canListen;
    standby.onchange = () => {
        conversation = false;
        stopListening();
        if (standby.checked) startListening('standby');
    };
    action('close').onclick = closePanel;
    action('confirm').onclick = () => run('Konfirmasi');
    action('cancel').onclick = () => run('Batal');
    root.querySelector('form').onsubmit = event => {
        event.preventDefault();
        if (busy && !speaker.active) return;
        const text = input.value;
        input.value = '';
        void run(text);
    };
    root.addEventListener('keydown', event => { if (event.key === 'Escape') closePanel(); });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { conversation = false; stopListening(); speaker.stop(); }
        else if (standby.checked) startListening('standby');
    });
    window.addEventListener('pagehide', () => { standby.checked = false; conversation = false; stopListening(); speaker.stop(); });
    micStatus(canListen ? 'Mikrofon mati' : unavailable);
}

const root = document.getElementById('voice-assistant');
if (root) mountAssistant(root);
