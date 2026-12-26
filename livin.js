// Draf transaksi dari screenshot riwayat kartu Mandiri e-Money di Livin'.
(function (root) {
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, ags: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
  const STAMP = /(\d{1,2})\s*(jan|feb|mar|apr|mei|may|jun|jul|agu|ags|agt|aug|sep|okt|oct|nov|des|dec)[a-z]*\s*(20\d\d)\D{0,5}(\d{2})[:.](\d{2})[:.](\d{2})\s*W[I1l]B/i;
  const AMOUNT = /([-–—~+]?)\s*R[pPo]\.?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)\s*$/;

  function lines(words) {
    const out = [];
    [...words].sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1)).forEach(w => {
      const y = (w.y0 + w.y1) / 2, l = out.find(l => Math.abs(l.y - y) < Math.max(12, (w.y1 - w.y0) * .7));
      if (l) l.words.push(w); else out.push({ y, words: [w] });
    });
    return out.map(l => ({ y: l.y, top: Math.min(...l.words.map(w => w.y0)), text: l.words.sort((a, b) => a.x0 - b.x0).map(w => w.text).join(' ').trim() })).sort((a, b) => a.y - b.y);
  }
  // Layar riwayat e-Money memakai jam sampai detik diikuti WIB
  const matches = words => lines(words.filter(w => w.x0 < words.width * .7)).filter(l => STAMP.test(l.text)).length >= 1;

  function history(words, width) {
    const left = lines(words.filter(w => w.x0 > width * .09 && w.x0 < width * .70));
    const right = lines(words.filter(w => w.x0 >= width * .70));
    let from = 0; const rows = [];
    left.forEach(l => {
      const m = l.text.match(STAMP); if (!m) return;
      // satu baris riwayat = judul (1-2 baris) di atas cap waktunya
      const top = Math.max(from, l.y - width * .22);
      const title = left.filter(x => x.y > top && x.y < l.y - 10 && /[a-z]{3}/i.test(x.text)).map(x => x.text).join(' ');
      const found = right.filter(x => x.y > top && x.y < l.y - 10).map(x => ({ top: x.top, m: x.text.match(AMOUNT) })).filter(x => x.m).pop();
      from = l.y + 10;
      // Di tepi atas layar, angka bisa tertimpa jam dan sinyal HP: jangan dipercaya
      const amount = found ? found.m : ['', '-', '0'], clipped = !found || found.top < width * .08;
      rows.push({ date: `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`, time: `${m[4]}:${m[5]}:${m[6]}`,
        title: title.replace(/^[^A-Za-z]+/, '').trim(), amount: Number(amount[2].replace(/[.,]/g, '')), income: amount[1] === '+' || /top\W?up/i.test(title), clipped });
    });
    return rows;
  }

  const RULES = [[/\bKC[IJ1l]\b|commuter/i, 'KRL', 'Public Transportation'], [/park/i, 'Parkir Stasiun', 'Parking Fee'],
    [/\bLRT\b/i, 'LRT', 'Public Transportation'], [/\bMRT\b/i, 'MRT', 'Public Transportation'], [/trans ?jakarta/i, 'Transjakarta', 'Public Transportation'], [/\btol\b|jasa ?marga/i, 'Tol', 'Public Transportation']];
  const isEmoney = name => /^e[- ]?money$/i.test(name || '');
  function place(title) {
    return title.replace(/pembayaran/i, '').replace(/^\s*ke\b/i, '').replace(/KC[IJ1l]( Jabodetabek)?|Parking/gi, '').replace(/^[\s\-–—]+|[\s\-–—]+$/g, '').replace(/\s+/g, ' ');
  }

  function drafts(rows, { accounts, categories, transactions, methods = {}, aliases = {} }) {
    const card = accounts.find(a => isEmoney(a.name)), taken = new Set();
    const bank = accounts.find(a => a.id === methods['emoney-topup'] && a !== card) || accounts.find(a => a.name === 'BTN') || accounts.find(a => a !== card);
    const category = name => (categories.find(c => c.kind === 'expense' && c.name === name) || categories.find(c => c.kind === 'expense' && c.name === 'Others') || categories.find(c => c.kind === 'expense')).id;
    return rows.map(r => {
      const x = { raw: '', date: r.date, amount: r.amount, account_id: card.id, to_account_id: null, category_id: null, on: true, why: '', note: `${r.time.slice(0, 5)} · e-Money`, hints: [] };
      if (r.income) Object.assign(x, { type: 'transfer', vendor: 'Top up e-Money', account_id: bank.id, to_account_id: card.id, method: 'emoney-topup', why: 'Cek akun sumbernya' });
      else {
        const rule = RULES.find(k => k[0].test(r.title)), where = place(r.title);
        Object.assign(x, { type: 'expense', vendor: rule ? rule[1] : where || 'e-Money', category_id: category(rule ? rule[2] : 'Public Transportation') });
        x.raw = 'emoney:' + (where || x.vendor);
        if (where) x.note += ' · ' + where;
        const seen = aliases[x.raw.toLowerCase()];
        if (seen && categories.some(c => c.id === seen.category_id)) Object.assign(x, { vendor: seen.vendor, category_id: seen.category_id, learned: true });
        else if (!rule) x.why = 'Jenisnya tidak terbaca, cek nama dan kategori';
      }
      // Sudah tercatat: satu catatan lama hanya menutup satu draf
      const same = t => !taken.has(t) && t.date === x.date && t.amount === x.amount;
      const dup = transactions.find(t => same(t) && (r.income
        ? (t.type === 'transfer' && t.to_account_id === card.id) || (t.type === 'expense' && isEmoney(t.vendor))
        : t.type === 'expense' && (t.account_id === card.id || (t.vendor || '').toLowerCase() === x.vendor.toLowerCase())));
      if (dup) { taken.add(dup); x.on = false; x.why = dup.type === 'expense' && r.income ? 'Top up ini sudah tercatat sebagai pengeluaran' : 'Sepertinya sudah tercatat'; }
      if (r.clipped) { x.on = false; x.why = 'Baris tertutup jam HP, cek nominalnya lalu centang'; }
      return x;
    });
  }
  // Screenshot tumpang tindih: waktu sampai detik membedakan tiap transaksi
  const merge = groups => [...new Map(groups.flat().sort((a, b) => b.clipped - a.clipped).map(r => [`${r.date} ${r.time}`, r])).values()].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

  const api = { matches, history, merge, drafts, isEmoney };
  if (typeof module !== 'undefined') module.exports = api; else root.Livin = api;
})(this);
