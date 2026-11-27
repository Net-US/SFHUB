import { ruleBasedParser, wakeWord } from './rule-based-parser.js';
import { createSpeaker, attachLevelMeter } from './audio.js';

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
    let busy = false, conversation = false;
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
        const previous = recognizer;
        recognizer = null;
        previous?.abort();
        stopMeter?.();
        stopMeter = null;
        micStatus(canListen ? 'Mikrofon mati' : unavailable);
    }

    async function reply(text) {
        role('reply').textContent = text;
        stopListening();
        if (panel.hidden || document.hidden) return;
        micStatus('Menyiapkan suara EI…');
        await speaker.speak(text);
        if (!recognizer && !speaker.active) micStatus(canListen ? 'Mikrofon mati' : unavailable);
    }

    function startListening(mode) {
        if (!canListen || recognizer || panel.hidden || speaker.active || busy || document.hidden) return;
        clearTimeout(restartTimer);
        const session = new Recognition();
        recognizer = session;
        session.lang = 'id-ID';
        session.continuous = mode === 'standby';
        session.interimResults = true;
        micStatus('Mengaktifkan mikrofon…');
        const readyText = mode === 'standby' ? 'Siaga · panggil “Halo EI”' : 'EI mendengarkan…';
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
                const text = event.results[i][0].transcript.trim();
                if (mode === 'standby' && !wakeWord.test(text)) continue;
                if (!event.results[i].isFinal) {
                    role('transcript').textContent = 'Anda · ' + text;
                    micStatus('Suara terdeteksi', 'hearing');
                    continue;
                }
                void run(text, true);
                return;
            }
        };
        session.onerror = event => {
            if (session !== recognizer) return;
            if (event.error === 'no-speech' && standby.checked) return;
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
            if (standby.checked) restartTimer = setTimeout(() => startListening('standby'), 600);
        };
        try { session.start(); } catch {
            recognizer = null;
            standby.checked = false;
            micStatus('Mikrofon belum bisa dimulai. Tekan lagi atau ketik perintah.');
        }
    }

    async function post(endpoint, data) {
        const response = await fetch(root.dataset[endpoint], {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json',
                'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]').content },
            body: JSON.stringify(data),
        });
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
            partial = result.accounts.length ? { missing: 'account', ...command } : null;
            for (const account of result.accounts) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'block w-full rounded-lg border p-2 text-left text-sm';
                button.textContent = account.label;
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

    async function run(text, fromMic = false, selection = null) {
        if (busy && speaker.active && !fromMic) {
            speaker.stop();
            setTimeout(() => run(text, false, selection), 0);
            return;
        }
        if (busy || !text.trim()) return;
        busy = true;
        stopListening();
        speaker.stop();
        role('transcript').textContent = 'Anda · ' + text;
        micStatus('EI memproses perintah…');
        try {
            const command = selection || await parser.parse(text, { ...partial, transactionId });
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
                        await reply('Membuka ' + target + '.');
                        window.location.assign(root.dataset[routes[target]]);
                    }
                }
            } else if (['finance.record', 'finance.balances', 'finance.set_balance', 'receipt.email'].includes(command.intent)) {
                await preview(command);
            } else {
                await reply(help);
            }
        } catch (error) {
            await reply(error instanceof TypeError ? 'Koneksi terputus. Periksa koneksi lalu coba kembali.' : error.message);
        } finally {
            busy = false;
            if (fromMic && (draft || partial || wakeWord.test(text) && !text.replace(wakeWord, '').trim())) startListening('reply');
            else if (standby.checked) startListening('standby');
            else if (conversation) startListening('manual');
        }
    }

    function closePanel() {
        standby.checked = false;
        conversation = false;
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
        if (recognizer) {
            standby.checked = false;
            conversation = false;
            stopListening();
        } else {
            conversation = canListen;
            if (opening) {
                await reply('Halo, saya EI. ' + (canListen ? 'Setelah sapaan ini, silakan bicara. Coba tanya apa yang bisa saya lakukan.' : 'Anda bisa mengetik perintah di sini.'));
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
        if (standby.checked || conversation) startListening(standby.checked ? 'standby' : 'manual');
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
