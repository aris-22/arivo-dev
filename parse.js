// Membaca nominal, tanggal, akun, dan vendor dari teks bukti transaksi.
(function (root) {
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
  function money(s) { // "15.500,00", "15,500.00", "15.500"
    const clean = s.replace(/[.,]\d{2}$/, '').replace(/[.,]/g, '');
    return Number(clean);
  }
  function receipt(text, { today, accounts = [], history = [] }) {
    const lines = String(text).split(/\n+/).map(x => x.trim()).filter(Boolean), all = lines.join('\n');
    const RP = /(?:\bRp|\bIDR)\.?\s*(\d[\d.,]*\d|\d)/gi;
    const amounts = s => [...s.matchAll(RP)].map(m => money(m[1])).filter(Boolean);
    // Baris "total" didahulukan; kalau labelnya di baris sendiri, lihat baris berikutnya
    let amount = 0;
    lines.forEach((l, i) => { if (!amount && /total|jumlah|nominal/i.test(l)) amount = amounts(l)[0] || amounts(lines[i + 1] || '')[0] || 0; });
    amount = amount || amounts(all)[0] || 0;

    let date = today, m;
    const iso = (y, mo, d) => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if ((m = all.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/))) date = iso(m[1], m[2], m[3]);
    else if ((m = all.match(/\b(\d{1,2})[\/-](\d{1,2})[\/-](20\d\d)\b/))) date = iso(m[3], m[2], m[1]);
    else if ((m = all.match(/\b(\d{1,2})\s+(jan|feb|mar|apr|mei|may|jun|jul|agu|agt|aug|sep|okt|oct|nov|des|dec)[a-z]*\.?\s+(20\d\d)/i))) date = iso(m[3], MONTHS[m[2].toLowerCase()], m[1]);

    const type = /\b(diterima|menerima|terima dana|dana masuk|cashback|refund|gaji|received)\b/i.test(all) ? 'income' : 'expense';
    const squash = s => s.toLowerCase().replace(/\s+/g, ''), flat = squash(all);
    const account = accounts.find(a => flat.includes(squash(a.name))) || (/\bbale\b/i.test(all) ? accounts.find(a => a.name === 'BTN') : null);

    const known = [...history].reverse().find(t => t.type === type && t.vendor && t.vendor.length > 2 && new RegExp(`\\b${t.vendor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(all));
    const labelled = all.match(/(?:pembayaran (?:ke|kepada)|bayar ke|kepada|merchant|nama merchant|penerima|dari)\s*[:\n]?\s*([^\n]{2,40})/i);
    const vendor = labelled ? labelled[1].replace(/\s*(?:Rp|IDR).*$/i, '').trim() : known ? known.vendor : '';
    const match = history.filter(t => t.type === type && vendor && (t.vendor || '').toLowerCase() === vendor.toLowerCase()).sort((a, b) => a.date.localeCompare(b.date)).pop();
    return { amount, date, type, vendor, account_id: account ? account.id : null, category_id: match ? match.category_id : null };
  }
  const api = { receipt };
  if (typeof module !== 'undefined') module.exports = api; else root.Parse = api;
})(this);
