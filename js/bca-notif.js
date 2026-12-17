/* Reads a BCA app notification (myBCA, BCA mobile) into a transaction.
 * Pure functions, no DOM: loaded on demand by js/app.js, tested by
 * scripts/bca-notif.test.js. BCA doesn't publish the notification wording, so
 * this is deliberately forgiving: it looks for an amount, a direction and a
 * merchant in Indonesian or English, and anything it can't read comes back
 * with ok: false so the user sees the raw text instead of a wrong row. */
(function (global) {
  'use strict';

  const MONTHS = {
    jan: 1, feb: 2, mar: 3, mrt: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7,
    aug: 8, agu: 8, agt: 8, agus: 8, sep: 9, sept: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12,
  };

  // Never a transaction, and never worth keeping.
  const SECRET = /\b(otp|kode verifikasi|kode rahasia|verification code|one[- ]time|pin)\b/i;
  // Marketing that happens to name an amount.
  const PROMO = /\b(cashback|promo|diskon|discount|dapatkan|hadiah|undian|voucher|gratis|ayo|yuk|nikmati|spesial|special offer)\b/i;
  // Something actually happened to the account.
  const DONE = /\b(berhasil|sukses|successful|success|telah|has been|have been|you (have )?(made|received|paid)|dana masuk|uang masuk|transfer|pembayaran|payment|transaksi|transaction|debit|kredit|credit|menerima|received|terima)\b/i;

  const INCOMING = /\b(dana masuk|uang masuk|transfer masuk|saldo masuk|kredit masuk|anda menerima|you (have )?received|incoming|transfer dari|transfer from|menerima transfer|diterima dari)\b/i;

  const STOP = '(?:berhasil|sukses|successful|sebesar|senilai|sejumlah|pada|tgl|tanggal|dengan|telah|sudah|on|was|has|is|for|untuk|melalui|via|ref|no\\.?\\s*ref|jam|pukul|at\\s+\\d)';
  const AMOUNT = /(?:rp\.?|idr)\s*([0-9][0-9.,]*)/gi;

  /** "IDR 15,000.00" / "Rp15.000,00" / "45.000" -> 15000 (integer rupiah). Same rules as the email parser. */
  function parseAmount(v) {
    let s = String(v || '').replace(/[^0-9.,]/g, '');
    if (!s) return NaN;
    const lastComma = s.lastIndexOf(','), lastDot = s.lastIndexOf('.');
    let sep = lastComma > lastDot ? ',' : lastDot > -1 ? '.' : '';
    if (sep && s.slice(s.lastIndexOf(sep) + 1).length === 3) sep = ''; // a thousands group, not decimals
    if (sep === ',') s = s.replace(/\./g, '').replace(',', '.');
    else if (sep === '.') s = s.replace(/,/g, '');
    else s = s.replace(/[.,]/g, '');
    return Math.round(parseFloat(s));
  }

  /** First amount that isn't a balance ("Saldo Rp 1.234.567"). */
  function findAmount(text) {
    AMOUNT.lastIndex = 0;
    let m;
    while ((m = AMOUNT.exec(text))) {
      const before = text.slice(Math.max(0, m.index - 24), m.index);
      if (/(saldo|balance|sisa|limit)[^0-9]*$/i.test(before)) continue;
      const n = parseAmount(m[1]);
      if (isFinite(n) && n > 0) return n;
    }
    return NaN;
  }

  const pad2 = (n) => String(n).padStart(2, '0');
  const isoOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const validISO = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad2(m)}-${pad2(d)}` : null);

  /** "17/12/2026", "17-12-26", "17 Des 2026", "12 Jun 2026" -> ISO, or null. */
  function findDate(text) {
    let m = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
    if (m) {
      const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      return validISO(y, Number(m[2]), Number(m[1]));
    }
    m = text.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})\b/);
    if (m) {
      const mon = MONTHS[m[2].toLowerCase()] || MONTHS[m[2].toLowerCase().slice(0, 3)];
      if (mon) return validISO(Number(m[3]), mon, Number(m[1]));
    }
    return null;
  }

  function daysApart(a, b) {
    const t = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
    return Math.abs(t(a) - t(b)) / 86400000;
  }

  function channelOf(text, incoming) {
    if (/qris/i.test(text)) return 'QRIS';
    if (/bi-?fast/i.test(text)) return 'BI-FAST';
    if (/virtual account|\bva\b/i.test(text)) return 'VIRTUAL ACCOUNT';
    if (/tarik tunai|cash withdrawal|withdraw/i.test(text)) return 'CASH WITHDRAWAL';
    if (/top[- ]?up/i.test(text)) return 'TOP UP';
    if (/transfer/i.test(text)) return incoming ? 'TRANSFER IN' : 'TRANSFER';
    if (/kartu debit|debit card|\bedc\b/i.test(text)) return 'DEBIT CARD';
    return incoming ? 'INCOMING' : '';
  }

  const NOT_A_NAME = /^(anda|you|your|rekening|account|myBCA|BCA mobile|BCA|aplikasi|app|sini|sana)$/i;

  function cleanName(s) {
    const v = String(s || '').replace(/^[\s:"'-]+|[\s:"'.,;!-]+$/g, '').replace(/\s+/g, ' ').trim();
    if (!v || !/[A-Za-z]/.test(v) || NOT_A_NAME.test(v) || v.length > 60) return '';
    return v;
  }

  /** The other party: a labelled field first ("Merchant: X"), then "ke X" / "to X" / "dari X". */
  function findName(text, incoming) {
    const label = text.match(/\b(?:nama merchant|merchant|nama toko|penerima|tujuan|beneficiary|pengirim|sender|payee)\s*:\s*([^\n,;]+?)(?=\s+[A-Za-z][A-Za-z ]{1,20}\s*:|[\n,;]|$)/i);
    if (label && cleanName(label[1])) return cleanName(label[1]);
    const words = incoming ? '(?:dari|from)' : '(?:ke|kepada|to|di|at)';
    const re = new RegExp('\\b' + words + '\\s+(.+?)(?=\\s+' + STOP + '\\b|\\s*[,;!\\n(]|\\.\\s|\\.$|\\s+(?:rp\\.?|idr)\\s*\\d|$)', 'gi');
    let m;
    while ((m = re.exec(text))) {
      const name = cleanName(m[1]);
      if (name && !/^(rp|idr)\b/i.test(name)) return name;
    }
    return '';
  }

  /**
   * n: { id, title, text, postedAt (ms), pkg }.
   * -> { ok: true, ref, date, amount, type: 'DB'|'CR', description, raw }
   *  | { ok: false, reason: 'secret'|'promo'|'no-amount'|'unclear', ref, date, raw }
   */
  function parse(n) {
    const title = String((n && n.title) || '').trim();
    const body = String((n && n.text) || '').trim();
    const raw = [title, body].filter(Boolean).join('\n');
    const text = raw.replace(/[ \t ]+/g, ' ');
    const posted = n && n.postedAt ? isoOf(new Date(Number(n.postedAt))) : isoOf(new Date());
    const base = { ref: 'NOTIF-' + String((n && n.id) || ''), date: posted, raw };

    if (SECRET.test(text)) return { ...base, ok: false, reason: 'secret' };
    const amount = findAmount(text);
    if (!isFinite(amount)) return { ...base, ok: false, reason: 'no-amount' };
    if (PROMO.test(text) && !/\b(berhasil|successful|dana masuk|you (have )?(made|received))\b/i.test(text)) return { ...base, ok: false, reason: 'promo' };
    if (!DONE.test(text)) return { ...base, ok: false, reason: 'unclear' };

    const incoming = INCOMING.test(text);
    const type = incoming ? 'CR' : 'DB';
    // The date in the text wins when it's close to when the notification came
    // (a late delivery after midnight); a stray date in the text doesn't.
    const said = findDate(text);
    const date = said && daysApart(said, posted) <= 3 ? said : posted;
    const channel = channelOf(text, incoming);
    const name = findName(text, incoming);
    const description = (channel && name ? `${channel} - ${name}` : name || channel || title || 'BCA')
      .toUpperCase().replace(/\s+/g, ' ').trim();

    return { ...base, ok: true, date, amount, type, description };
  }

  global.TMNotif = { parse: parse, parseAmount: parseAmount, findDate: findDate };
})(typeof window !== 'undefined' ? window : globalThis);
