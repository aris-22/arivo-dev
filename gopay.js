// Menyusun draf transaksi dari kata-kata hasil baca screenshot Riwayat GoPay.
(function (root) {
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
  const DATE = /(\d{1,2})\s+(jan|feb|mar|apr|mei|may|jun|jul|agu|agt|aug|sep|okt|oct|nov|des|dec)[a-z]*\.?\s+(20\d\d)/i;
  const AMOUNT = /^([-–—~+]?)\s*R[pPo]\.?\s*(\d{1,3}(?:[.,]\d{3})*|\d+)$/;

  // words: [{text,x0,x1,y0,y1}], width: lebar gambar
  function lines(words) {
    const out = [];
    [...words].sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1)).forEach(w => {
      const y = (w.y0 + w.y1) / 2, l = out.find(l => Math.abs(l.y - y) < Math.max(10, (w.y1 - w.y0) * .7));
      if (l) l.words.push(w); else out.push({ y, words: [w] });
    });
    return out.map(l => ({ y: l.y, text: l.words.sort((a, b) => a.x0 - b.x0).map(w => w.text).join(' ').trim() })).sort((a, b) => a.y - b.y);
  }
  function history(words, width) {
    const d = width * .055;
    const left = lines(words.filter(w => w.x0 > width * .19 && w.x0 < width * .58));
    const right = lines(words.filter(w => w.x0 >= width * .58));
    const all = lines(words);
    const dates = all.map(l => ({ y: l.y, m: l.text.match(DATE) })).filter(x => x.m)
      .map(x => ({ y: x.y, date: `${x.m[3]}-${String(MONTHS[x.m[2].toLowerCase()]).padStart(2, '0')}-${x.m[1].padStart(2, '0')}` }));
    const rows = [];
    right.forEach(r => {
      const m = r.text.replace(/\s+/g, '').match(AMOUNT);
      if (!m) return;
      const amount = Number(m[2].replace(/[.,]/g, ''));
      const title = left.find(l => l.y > r.y - d * .6 && l.y < r.y + d * .9 && /[a-z]{3}/i.test(l.text));
      if (!amount || !title) return;
      const sub = left.find(l => l.y > title.y + d * .5 && l.y < title.y + d * 1.4 && !DATE.test(l.text));
      const method = right.find(l => l.y > r.y + d * .5 && l.y < r.y + d * 1.4 && /[a-z]{2}/i.test(l.text));
      const card = method && method.text.match(/xx-?\s?\d{4}/i);
      const day = dates.filter(x => x.y < r.y).pop();
      rows.push({ date: day ? day.date : '', name: title.text.replace(/\s+\S$/, '').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.)]+$/g, ''), sub: sub ? sub.text : '',
        method: card ? card[0] : method ? (method.text.match(/.*(jago|coins|gopay|saldo)/i) || [method.text])[0].trim() : '', amount, income: !/[-–—~]/.test(m[1]) });
    });
    return rows;
  }

  const KEYWORDS = [[/kopi|coffee/i, 'Coffee Shop'], [/warung|sayur|resto|makan|bakso|ayam|nasi|mie|food/i, 'Food & Beverage'], [/indomaret|alfamart|alfamidi/i, 'Jajan'],
    [/station|stasiun|goride|gocar|gojek|krl|mrt|transjakarta/i, 'Public Transportation']];
  function guessCategory(name, type, past, categories) {
    const same = past.filter(t => t.type === type && t.vendor).sort((a, b) => a.date.localeCompare(b.date)), n = name.toLowerCase();
    const usable = t => t && categories.some(c => c.id === t.category_id);
    const exact = same.filter(t => t.vendor.toLowerCase() === n).pop();
    if (usable(exact)) return exact.category_id;
    const find = x => categories.find(c => c.kind === type && c.name === x);
    const rule = type === 'expense' && KEYWORDS.find(k => k[0].test(name));
    const part = !rule && same.filter(t => t.vendor.length >= 4 && n.includes(t.vendor.toLowerCase())).pop();
    if (usable(part)) return part.category_id;
    const c = (rule && find(rule[1])) || find(type === 'expense' ? 'Others' : 'Additional Income') || categories.find(c => c.kind === type);
    return c.id;
  }

  // Saran dari riwayat: cocokkan nama, nominal, dan hari. Tanpa nama yang mirip, nominal harus persis dan berulang.
  const GENERIC = new Set(['toko', 'the', 'dan', 'station', 'stasiun', 'cabang', 'indonesia']);
  const tokens = s => (String(s).toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(w => !GENERIC.has(w));
  function suggest(row, past, categories) {
    const words = tokens(row.name), rule = KEYWORDS.find(k => k[0].test(row.name)), weekday = d => d ? new Date(d + 'T00:00').getDay() : -1;
    const ruled = rule && categories.find(c => c.kind === row.type && c.name === rule[1]);
    const groups = {};
    past.filter(t => t.type === row.type && t.vendor && categories.some(c => c.id === t.category_id)).forEach(t => {
      const own = tokens(t.vendor), name = own.filter(w => words.includes(w)).length;
      const gap = Math.abs(t.amount - row.amount) / row.amount;
      const score = name * 3 + (ruled && t.category_id === ruled.id ? 1 : 0) + (gap === 0 ? 2 : gap <= .15 ? 1 : 0) + (weekday(t.date) === weekday(row.date) ? .5 : 0);
      const g = groups[t.vendor.toLowerCase() + '|' + t.category_id] ||= { vendor: t.vendor, category_id: t.category_id, count: 0, exact: 0, score: 0, name: 0, amounts: [] };
      g.count++; g.amounts.push(t.amount); if (gap === 0) g.exact++;
      g.score = Math.max(g.score, score); g.name = Math.max(g.name, name);
    });
    const all = Object.values(groups), named = all.filter(g => g.name);
    return (named.length ? named : all.filter(g => g.exact >= 2))
      .sort((a, b) => (b.score + Math.log(b.count)) - (a.score + Math.log(a.count))).slice(0, 3)
      .map(g => ({ vendor: g.vendor, category_id: g.category_id, count: g.count, named: g.name > 0, median: g.amounts.sort((a, b) => a - b)[g.amounts.length >> 1] }));
  }

  // Draf: akun, jenis, kategori, dan alasan kalau tidak dicentang
  function drafts(rows, { accounts, categories, transactions, past, methods = {}, aliases = {} }) {
    const byName = n => accounts.find(a => a.name.toLowerCase() === n.toLowerCase());
    const taken = new Set();
    return rows.map(r => {
      const card = /visa|xx/i.test(r.method);
      const account = accounts.find(a => a.id === methods[r.method]) || (card ? null : byName('GoPay')) || accounts[0];
      const x = { raw: r.name, date: r.date, vendor: r.name, amount: r.amount, method: r.method, type: r.income ? 'income' : 'expense', account_id: account.id, to_account_id: null, category_id: null, on: true, why: '' };
      const cash = byName('Cash'), wallet = byName('GoPay'), topup = /top ?up/i.test(r.name) && !!wallet;
      if (topup) { // isi saldo selalu pindah dana: dari akun sumber ke GoPay
        let from = account;
        if (r.income && from.id === wallet.id) from = accounts.find(a => a.id !== wallet.id && a !== cash) || wallet;
        Object.assign(x, { type: 'transfer', account_id: from.id, to_account_id: wallet.id });
      } else if (/tarik tunai/i.test(r.name) && cash) Object.assign(x, { type: 'transfer', to_account_id: cash.id });
      else {
        const seen = aliases[r.name.toLowerCase()];
        x.hints = suggest({ ...r, type: x.type }, past, categories);
        if (seen && categories.some(c => c.id === seen.category_id && c.kind === x.type)) Object.assign(x, { vendor: seen.vendor, category_id: seen.category_id, learned: true });
        else x.category_id = x.hints[0] && x.hints[0].named ? x.hints[0].category_id : guessCategory(r.name, x.type, past, categories);
      }
      if (topup && x.account_id === wallet.id) { x.on = false; x.why = 'Dana pindah di akun yang sama, tidak perlu dicatat'; }
      else if (topup) x.why = 'Cek akun sumbernya';
      if (card && !methods[r.method]) x.why = 'Cek akunnya (kartu ' + r.method + ')';
      // Sudah tercatat: tanggal, nominal, dan arah uang sama; satu catatan hanya menutup satu draf
      const dup = transactions.find(t => !taken.has(t) && t.date === x.date && t.amount === x.amount && (x.type === 'income' ? t.type === 'income' : t.type === 'expense' || t.type === 'transfer'));
      if (dup) { taken.add(dup); x.on = false; x.why = 'Sepertinya sudah tercatat'; }
      if (!x.date) { x.on = false; x.why = 'Tanggal tidak terlihat, isi dulu'; }
      return x;
    });
  }

  // Screenshot yang saling tumpang tindih: baris sama dari gambar berbeda dihitung sekali
  function merge(groups) {
    const key = r => [r.date, r.amount, r.name.toLowerCase().slice(0, 8), r.sub].join('|'), out = [], count = {};
    groups.forEach(rows => {
      const here = {};
      rows.forEach(r => { const k = key(r); here[k] = (here[k] || 0) + 1; if (here[k] > (count[k] || 0)) out.push(r); });
      Object.keys(here).forEach(k => count[k] = Math.max(count[k] || 0, here[k]));
    });
    return out;
  }
  const api = { history, drafts, merge, suggest };
  if (typeof module !== 'undefined') module.exports = api; else root.GoPay = api;
})(this);
