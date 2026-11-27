import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRupiah, ruleBasedParser, wakeWord, accountChoice } from '../../public/js/voice/rule-based-parser.js';

test('nominal rupiah mencakup angka, satuan, dan bilangan lisan', () => {
    for (const [text, value] of [
        [' Rp150.000 ', 150000], ['25 ribu rupiah', 25000], ['seribu', 1000],
        ['seratus lima puluh ribu', 150000], ['sejuta dua ratus ribu sebelas', 1200011],
        ['dua belas miliar', 12000000000], ['dua ratus tiga belas', 213],
    ]) assert.equal(parseRupiah(text), value, text);
});

test('nominal ambigu, negatif, dan di luar batas meminta klarifikasi', () => {
    for (const text of ['', 'nol', '-100', 'tiga atau empat ribu', '2.50', '1,5', 'dua ribu juta', '10000000000000']) {
        assert.equal(parseRupiah(text), null, text);
    }
});

test('wake word dan perintah dipetakan ke intent yang dikenal', () => {
    assert.equal(wakeWord.test('Halo EI, buka keuangan'), true);
    assert.equal(wakeWord.test('kemarin EI bicara'), false);
    assert.deepEqual(ruleBasedParser.parse('Halo Sistem, buka kalender.'), { intent: 'open', args: { target: 'kalender' } });
    assert.equal(ruleBasedParser.parse('jangan simpan').intent, 'cancel');
    assert.equal(ruleBasedParser.parse('ya, simpan').intent, 'confirm');
    assert.equal(ruleBasedParser.parse('hapus semua transaksi').intent, 'unknown');
});

test('klarifikasi mempertahankan jenis transaksi, akun, dan kategori', () => {
    const first = ruleBasedParser.parse('catat pengeluaran dari akun Tunai kategori Makan');
    assert.equal(first.args.amount, null);
    const next = ruleBasedParser.parse('dua puluh lima ribu', { args: first.args, missing: 'amount' });
    assert.deepEqual(next.args, { type: 'expense', amount: 25000, account: 'Tunai', category: 'Makan', description: null });
    const chosen = ruleBasedParser.parse('akun BCA', { args: next.args, missing: 'account' });
    assert.equal(chosen.args.amount, 25000);
    assert.equal(chosen.args.account, 'BCA');
});

test('EI mengenali sapaan, bantuan, total, rincian dan gabungan akun', () => {
    assert.equal(ruleBasedParser.parse('Halo EI!').intent, 'hello');
    assert.equal(ruleBasedParser.parse('apa yang bisa kamu lakukan?').intent, 'help');
    for (const input of ['total aset saya berapa', 'sebutkan saya totalnya']) {
        assert.deepEqual(ruleBasedParser.parse(input), { intent: 'finance.balances', args: { names: [], details: false } });
    }
    assert.deepEqual(ruleBasedParser.parse('berapa cash dan saldo BRI saya?').args.names, ['cash', 'BRI']);
    assert.deepEqual(ruleBasedParser.parse('rincian aset uang saya').args, { names: [], details: true });
});

test('perubahan saldo mendukung nol dan jawaban bertahap', () => {
    const initial = ruleBasedParser.parse('ubah saldo');
    assert.deepEqual(initial, { intent: 'finance.set_balance', args: { account: '', amount: null } });
    const account = ruleBasedParser.parse('BRI', { ...initial, missing: 'account' });
    const final = ruleBasedParser.parse('nol', { ...account, missing: 'amount' });
    assert.deepEqual(final.args, { account: 'BRI', account_id: undefined, amount: 0 });
    assert.deepEqual(ruleBasedParser.parse('ubah saldo BRI menjadi 25 ribu').args, { account: 'BRI', amount: 25000 });
    assert.equal(ruleBasedParser.parse('ubah saldo di tunai').args.account, 'tunai');
    assert.deepEqual(ruleBasedParser.parse('ubah saldo di go-pay jadi 40.000').args, { account: 'go-pay', amount: 40000 });
});

test('pilihan nomor mengacu urutan daftar dan menolak nomor ambigu', () => {
    assert.deepEqual(accountChoice('saya pilih yang kedua ya', 8), { index: 1 });
    assert.deepEqual(accountChoice('ambil nomor 3', 8), { index: 2 });
    assert.deepEqual(accountChoice('ke-4', 8), { index: 3 });
    assert.deepEqual(accountChoice('pilih yang kesepuluh', 8), { invalid: true });
    assert.deepEqual(accountChoice('kedua atau ketiga', 8), { invalid: true });
    assert.equal(accountChoice('empat puluh ribu', 8), null);
});
test('judul transaksi disimpan bersama nominal dan jawaban lanjutan', () => {
    assert.deepEqual(ruleBasedParser.parse('tambah pengeluaran makan siang 25 ribu dari akun Tunai').args,
        { type: 'expense', amount: 25000, description: 'makan siang', account: 'Tunai', category: null });
    const first = ruleBasedParser.parse('tambah pemasukan');
    const amount = ruleBasedParser.parse('150 ribu', { ...first, missing: 'amount' });
    const title = ruleBasedParser.parse('Gaji proyek', { ...amount, missing: 'description' });
    assert.equal(title.args.description, 'Gaji proyek');
    assert.equal(title.args.amount, 150000);
});
