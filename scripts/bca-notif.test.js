// Run with:  node scripts/bca-notif.test.js   (part of npm test)
// BCA doesn't publish its notification wording, so these samples are the
// shapes we expect. When a real notification doesn't parse, paste its text in
// here as a new case before changing js/bca-notif.js.
'use strict';
require('../js/bca-notif.js');
const { parse, parseAmount, findDate } = globalThis.TMNotif;

let failures = 0;
function check(name, cond, got) {
  if (cond) console.log(`  ok  ${name}`);
  else { failures++; console.log(`FAIL  ${name}` + (got !== undefined ? ` -> got: ${JSON.stringify(got)}` : '')); }
}

// 17 Dec 2026, 12:30 local time.
const POSTED = new Date(2026, 11, 17, 12, 30).getTime();
const n = (title, text, extra = {}) => ({ id: 'abc', title, text, postedAt: POSTED, pkg: 'com.bca.mybca.omni.android', ...extra });

function expect(label, input, want) {
  const r = parse(input);
  for (const [k, v] of Object.entries(want)) check(`${label}: ${k} = ${JSON.stringify(v)}`, r[k] === v, r[k]);
  return r;
}

console.log('QRIS payments');
expect('qris id', n('myBCA', 'Pembayaran QRIS Rp45.000 ke WARUNG BU SRI berhasil'),
  { ok: true, amount: 45000, type: 'DB', description: 'QRIS - WARUNG BU SRI', date: '2026-12-17', ref: 'NOTIF-abc' });
expect('qris di + date', n('Transaksi Berhasil', 'Transaksi QRIS sebesar Rp 25.000,00 di KOPI KENANGAN SENOPATI berhasil pada 16/12/2026 23:58:11'),
  { ok: true, amount: 25000, type: 'DB', description: 'QRIS - KOPI KENANGAN SENOPATI', date: '2026-12-16' });
expect('qris en', n('Transaction successful', 'You have made a QRIS payment of IDR 15,000.00 to OVO MERCHANT on 17 Dec 2026.'),
  { ok: true, amount: 15000, type: 'DB', description: 'QRIS - OVO MERCHANT' });
expect('labelled merchant', n('Pembayaran QRIS Berhasil', 'Nominal: Rp 32.500\nMerchant: INDOMARET SENOPATI\nTanggal: 17 Des 2026'),
  { ok: true, amount: 32500, description: 'QRIS - INDOMARET SENOPATI', date: '2026-12-17' });

console.log('\ntransfers');
expect('transfer out, balance ignored', n('BCA mobile', 'Transfer Rp 100.000 ke BUDI SANTOSO berhasil. Saldo Rp 2.345.000'),
  { ok: true, amount: 100000, type: 'DB', description: 'TRANSFER - BUDI SANTOSO' });
expect('balance first', n('BCA mobile', 'Saldo Rp 2.345.000. Pembayaran Rp 50.000 ke PLN berhasil'),
  { ok: true, amount: 50000, description: 'PLN' });
expect('incoming', n('Dana Masuk', 'Dana masuk Rp 1.500.000 dari JOHN DOE'),
  { ok: true, amount: 1500000, type: 'CR', description: 'INCOMING - JOHN DOE' });
expect('incoming transfer', n('myBCA', 'Anda menerima transfer Rp 250.000 dari SITI AMINAH via BI-FAST'),
  { ok: true, amount: 250000, type: 'CR', description: 'BI-FAST - SITI AMINAH' });

console.log('\nnot transactions');
expect('otp', n('myBCA', 'Kode OTP Anda 123456 untuk transaksi Rp 50.000. Jangan berikan kode ini.'), { ok: false, reason: 'secret' });
expect('promo', n('Promo!', 'Dapatkan cashback Rp 20.000 untuk pembayaran QRIS pertamamu'), { ok: false, reason: 'promo' });
expect('no amount', n('myBCA', 'Login berhasil di perangkat baru'), { ok: false, reason: 'no-amount' });
expect('unclear', n('myBCA', 'Rp 10.000'), { ok: false, reason: 'unclear' });
const kept = parse(n('myBCA', 'Rp 10.000'));
check('unclear keeps raw text', kept.raw === 'myBCA\nRp 10.000', kept.raw);

console.log('\ndates');
expect('far-off date in text ignored', n('myBCA', 'Pembayaran Rp 10.000 ke TOKO A berhasil. Berlaku s.d. 01/01/2027'),
  { ok: true, date: '2026-12-17' });
check('findDate dd/mm/yy', findDate('pada 05/07/26') === '2026-07-05', findDate('pada 05/07/26'));
check('findDate Indonesian month', findDate('17 Agustus 2026') === '2026-08-17', findDate('17 Agustus 2026'));

console.log('\namounts');
for (const [s, v] of [['Rp45.000', 45000], ['IDR 15,000.00', 15000], ['Rp 25.000,00', 25000], ['1.500.000', 1500000], ['Rp 999', 999]]) {
  check(`parseAmount(${s}) = ${v}`, parseAmount(s) === v, parseAmount(s));
}

if (failures) { console.log(`\n${failures} failing`); process.exit(1); }
console.log('\nall ok');
