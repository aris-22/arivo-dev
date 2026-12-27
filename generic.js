// Draf transaksi dari screenshot riwayat bank atau e-wallet apa pun: tanpa posisi kolom tetap.
// Tiap baris yang memuat nominal "Rp" dianggap satu transaksi. Judul diambil dari teks di kirinya
// atau baris di atasnya, tanggal dari baris tanggal terdekat di atasnya.
(function (root) {
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
  const DATE_TXT = /(\d{1,2})\s+(jan|feb|mar|apr|mei|may|jun|jul|agu|agt|aug|sep|okt|oct|nov|des|dec)[a-z]*\.?\s+(20\d\d)/i;
  const DATE_NUM = /\b(\d{1,2})[\/-](\d{1,2})[\/-](20\d\d)\b/;
  const DATE_ISO = /\b(20\d\d)-(\d{2})-(\d{2})\b/;
  const AMOUNT = /([-–—+]?)\s*R[pP]\.?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)/g;
  const AMOUNT_ONE = /R[pP]\.?\s*\d/;
  const INCOME = /masuk|diterima|terima|refund|cashback|gaji|received|credit|setoran/i;

  // words: [{text,x0,x1,y0,y1}]
  function lines(words) {
    const out = [];
    [...words].sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1)).forEach(w => {
      const y = (w.y0 + w.y1) / 2, l = out.find(l => Math.abs(l.y - y) < Math.max(10, (w.y1 - w.y0) * .7));
      if (l) l.words.push(w); else out.push({ y, words: [w] });
    });
    return out.map(l => ({ y: l.y, text: l.words.sort((a, b) => a.x0 - b.x0).map(w => w.text).join(' ').trim() })).sort((a, b) => a.y - b.y);
  }
  function dateOf(text) {
    let m;
    if ((m = text.match(DATE_ISO))) return `${m[1]}-${m[2]}-${m[3]}`;
    if ((m = text.match(DATE_NUM))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if ((m = text.match(DATE_TXT))) return `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return '';
  }
  function history(words) {
    const ls = lines(words), rows = [];
    ls.forEach((l, i) => {
      const matches = [...l.text.matchAll(AMOUNT)];
      if (!matches.length) return;
      const m = matches[matches.length - 1], amount = Number(m[2].replace(/[.,]/g, ''));
      if (!amount) return;
      // Judul: teks di kiri nominal pada baris yang sama, atau baris di atasnya yang memuat huruf
      let title = l.text.slice(0, m.index).replace(/[\s:|·•-]+$/, '').trim();
      if (!/[a-z]{3}/i.test(title) || dateOf(title)) {
        title = '';
        for (let j = i - 1; j >= 0 && j >= i - 2; j--) {
          const t = ls[j].text;
          if (/[a-z]{3}/i.test(t) && !AMOUNT_ONE.test(t) && !dateOf(t) && !/^\W*\d/.test(t)) { title = t; break; }
        }
      }
      if (!title) return;
      let date = '';
      for (let j = i; j >= 0 && !date; j--) date = dateOf(ls[j].text);
      const sign = m[1], income = sign === '+' || (sign === '' && INCOME.test(l.text));
      const name = title.replace(/\s+(?:Rp|IDR)\b.*$/i, '').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.)]+$/g, '');
      if (name) rows.push({ date, name, sub: '', method: '', amount, income: income && sign !== '-' && sign !== '–' && sign !== '—' });
    });
    return rows;
  }
  const amounts = words => lines(words).flatMap(l => { const m = [...l.text.matchAll(AMOUNT)].pop(); return m ? [Number(m[2].replace(/[.,]/g, ''))] : []; }).filter(Boolean);
  const api = { history, amounts, lines, dateOf };
  if (typeof module !== 'undefined') module.exports = api; else root.Generic = api;
})(this);
