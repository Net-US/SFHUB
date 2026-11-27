const units = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan'];
const scales = { triliun: 1e12, miliar: 1e9, juta: 1e6, ribu: 1e3 };

function belowHundred(words) {
    if (words.length === 1) {
        if (words[0] === 'sepuluh') return 10;
        if (words[0] === 'sebelas') return 11;
        const digit = units.indexOf(words[0]);
        return digit < 0 ? null : digit;
    }
    const tens = units.indexOf(words[0]);
    if (tens < 2) return null;
    if (words.length === 2 && words[1] === 'belas') return 10 + tens;
    if (words[1] !== 'puluh') return null;
    if (words.length === 2) return 10 * tens;
    const ones = units.indexOf(words[2]);
    return words.length === 3 && ones > 0 ? 10 * tens + ones : null;
}

function groupValue(words) {
    if (words.length === 1 && /^\d{1,3}$/.test(words[0])) return Number(words[0]);
    let hundreds = 0;
    if (words[0] === 'seratus') {
        hundreds = 100;
        words = words.slice(1);
    } else if (words[1] === 'ratus' && units.indexOf(words[0]) > 0) {
        hundreds = 100 * units.indexOf(words[0]);
        words = words.slice(2);
    }
    if (!words.length) return hundreds || null;
    const rest = belowHundred(words);
    return rest === null ? null : hundreds + rest;
}

export function parseRupiah(input) {
    const text = input.trim().toLowerCase().replace(/^rp\.?\s*/, '').replace(/\s*rupiah$/, '').trim();
    const valid = value => Number.isSafeInteger(value) && value > 0 && value <= 9999999999999 ? value : null;
    if (/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(text)) return valid(Number(text.replaceAll('.', '')));
    const words = text.replace(/\bseribu\b/g, 'satu ribu').replace(/\bsejuta\b/g, 'satu juta').split(/\s+/);
    let total = 0, previousScale = Infinity, group = [];
    for (const word of words) {
        if (!Object.hasOwn(scales, word)) {
            group.push(word);
            continue;
        }
        const value = groupValue(group);
        if (!value || scales[word] >= previousScale) return null;
        previousScale = scales[word];
        total += value * previousScale;
        group = [];
    }
    const tail = group.length ? groupValue(group) : 0;
    return tail === null ? null : valid(total + tail);
}

export const wakeWord = /^(?:(?:halo|hai|hey|hei)\s+)?(?:e[\s.-]?i|ei|ey|halo\s+sistem)\b[\s,.:!-]*/i;

function splitAmount(value, allowZero = false) {
    const words = value.trim().split(/\s+/);
    const isNumberWord = /^(?:[\d.,+-]+|nol|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|seratus|sepuluh|sebelas|sejuta|seribu|ratus|puluh|belas|ribu|juta|miliar|triliun|rp\.?\d*)$/i;
    const start = words.findIndex(word => isNumberWord.test(word));
    if (start < 0) return { amount: null, title: value.trim() };
    let end = start;
    while (end < words.length && (isNumberWord.test(words[end]) || /^rupiah$/i.test(words[end]))) end++;
    if (words.slice(end).some(word => isNumberWord.test(word))) return { amount: null, title: '' };
    const title = [...words.slice(0, start), ...words.slice(end)].join(' ')
        .replace(/\b(?:sebesar|senilai|sejumlah|seharga|untuk|dengan judul|berjudul|judul|bernama)\b/gi, '').trim();
    const raw = words.slice(start, end).join(' ');
    return { amount: allowZero ? balanceAmount(raw) : parseRupiah(raw), title };
}

function balanceAmount(text) {
    return /^(?:nol|0)(?:\s+rupiah)?$/i.test(text.trim()) ? 0 : parseRupiah(text);
}

function cleanAccount(text) {
    return text.replace(/\b(?:saldo|saya|rekening|akun|berapa|sekarang|saat ini|di)\b/gi, '').replace(/\s+/g, ' ').trim();
}

export function accountChoice(text, count) {
    const ordinals = ['pertama', 'kedua', 'ketiga', 'keempat', 'kelima', 'keenam', 'ketujuh', 'kedelapan', 'kesembilan', 'kesepuluh'];
    const matches = [...text.toLowerCase().matchAll(/\b(pertama|kedua|ketiga|keempat|kelima|keenam|ketujuh|kedelapan|kesembilan|kesepuluh|nomor\s+\d+|ke[-\s]?\d+)\b/g)];
    if (!matches.length) return null;
    const positions = new Set(matches.map(match => {
        const index = ordinals.indexOf(match[1]);
        return index >= 0 ? index + 1 : Number(match[1].match(/\d+/)[0]);
    }));
    if (positions.size !== 1) return { invalid: true };
    const position = [...positions][0];
    return position >= 1 && position <= count ? { index: position - 1 } : { invalid: true };
}

// Strategies may also return a Promise. The widget only dispatches known intents.
export const ruleBasedParser = {
    parse(input, context = {}) {
        const text = input.trim().replace(/\s+/g, ' ').replace(wakeWord, '').replace(/[.!?,]+$/, '').trim()
            .replace(/^(?:(?:saya|aku) (?:mau|ingin)|tolong)\s+/i, '');
        const lower = text.toLowerCase();
        if (!text || /^(?:halo|hai|tes(?: suara| mikrofon)?|(?:apa(?:kah)? )?(?:kamu|anda|ei) (?:bisa )?(?:mendengar|dengar)(?: saya)?)$/.test(lower)) return { intent: 'hello' };
        if (/bantuan|contoh perintah|kata kunci|(?:apa|fitur|perintah).*(?:bisa|lakukan|tersedia|didukung)|bisa (?:ngapain|apa)|kemampuan/.test(lower)) return { intent: 'help' };
        if (/^(?:ya(?:,?\s+(?:simpan|kirim|lanjutkan))?|simpan|kirim|konfirmasi)$/.test(lower)) return { intent: 'confirm' };
        if (/^(?:batal|batalkan|jangan simpan|jangan kirim)$/.test(lower)) return { intent: 'cancel' };
        const nav = lower.match(/^(?:buka|tampilkan|tunjukkan)\s+(?:halaman\s+)?(keuangan|kalender|tracker|dasbor|dashboard|notifikasi)$/);
        if (nav) return { intent: 'open', args: { target: nav[1] } };
        if (/^kirim (?:bukti|ringkasan) transaksi(?: ini)? (?:ke|lewat) (?:email|surel)(?: saya)?$/.test(lower)) {
            return { intent: 'receipt.email', args: { transaction_id: context.transactionId } };
        }
        const update = text.match(/^(?:tolong\s+)?(?:ubah|mengubah|ganti|atur|setel|update|perbarui)\s+saldo\b\s*(.*)$/i);
        if (update) {
            const [before, after] = update[1].split(/\b(?:menjadi|jadi|sebesar|ke)\b/i);
            if (after !== undefined) return { intent: 'finance.set_balance', args: { account: cleanAccount(before), amount: balanceAmount(after) } };
            const { title, amount } = splitAmount(before, true);
            return { intent: 'finance.set_balance', args: { account: cleanAccount(title), amount } };
        }
        if (context.missing === 'account' && /^(?:saldo|akun|rekening)\s/i.test(text) && !/\bberapa\b/i.test(text)) {
            return { intent: context.intent, args: { ...context.args, account: cleanAccount(text), account_id: undefined } };
        }
        if (/^(?:berapa|sebutkan|bacakan|rincian|rincikan|total|saldo|cek|aset|berapa banyak|uang saya)\b/i.test(text)
            && !/^(?:berapa|sebutkan|cek)\s+(?:perintah|fitur)\b/i.test(text)) {
            const names = text.replace(/\b(?:berapa|sebutkan|bacakan|rincian|rincikan|total(?:nya)?|jumlah(?:nya)?|semua|seluruh|detail|aset|keuangan|uang|yang|saya|punya|miliki|cek|di|masing-masing|satu per satu|satu satu)\b/gi, ' ')
                .split(/\s+(?:dan|serta|ditambah)\s+|[,+&]/i).map(cleanAccount).filter(Boolean);
            return { intent: 'finance.balances', args: { names, details: /rinci|detail|satu per satu|masing-masing/i.test(text) || /^aset saya berapa/i.test(text) } };
        }
        const match = text.match(/^(?:(?:tolong\s+)?(?:catat(?:kan)?|tambah(?:kan)?|menambah|buat(?:kan)?|masukkan)\s+)?(pemasukan|pengeluaran)\b\s*(.*)$/i);
        if (match) {
            const [details, category] = match[2].split(/\s+kategori\s+/i);
            const parts = details.match(/^(.*?)(?:\s*(?:\bke\s+(?:akun\s+)?|\bdari\s+(?:akun\s+)?|\bdi\s+akun\s+)(.+))?$/i);
            const [account, suffixTitle] = (parts[2] || '').split(/\s+(?:untuk|dengan judul|berjudul|bernama)\s+/i);
            const { amount, title } = splitAmount(parts[1]);
            return { intent: 'finance.record', args: {
                type: match[1].toLowerCase() === 'pemasukan' ? 'income' : 'expense',
                amount, description: suffixTitle || title || null, account: account || null, category: category || null,
            } };
        }
        if (context.missing === 'amount') {
            const amount = context.intent === 'finance.set_balance' ? balanceAmount(text) : parseRupiah(text);
            return { intent: context.intent || 'finance.record', args: { ...context.args, amount } };
        }
        if (context.missing === 'description') return { intent: 'finance.record', args: { ...context.args, description: text } };
        if (context.missing === 'account' && text) {
            return { intent: context.intent || 'finance.record', args: { ...context.args, account: cleanAccount(text), account_id: undefined } };
        }
        return { intent: 'unknown' };
    },
};
