// Menu Transactions: pencarian, filter, rentang waktu, ringkasan, dan ekspor hasil saringan.
window.TxPage = function (ctx) {
  const { $, el, rp } = ctx;
  const fmt = (d, o) => new Date(d + 'T00:00').toLocaleDateString('id-ID', o || { day: 'numeric', month: 'short', year: 'numeric' });
  const RANGES = [['period', 'Periode'], ['7', '7 hari'], ['30', '30 hari'], ['90', '3 bulan'], ['year', 'Tahun ini'], ['all', 'Semua'], ['custom', 'Pilih tanggal']];
  const TYPES = { expense: 'Keluar', income: 'Masuk', transfer: 'Transfer', save: 'Tabungan', adjust: 'Penyesuaian', claim: 'Talangan kantor dan teman' };
  const EMPTY = () => ({ q: '', type: '', account: '', category: '', min: '', max: '', sort: 'new', range: 'period', shift: 0, from: '', to: '' });
  const FIELDS = { q: 'search', type: 'searchType', account: 'fAccount', min: 'fMin', max: 'fMax', sort: 'fSort', from: 'fFrom', to: 'fTo' };
  let f = EMPTY(), limit = 100, rows = [], pick = null; // pick: id yang dipilih, null bila bukan mode pilih

  function range() {
    const now = ctx.today();
    if (f.range === 'period') return Ledger.periodRange(Ledger.shiftMonth(Ledger.periodOf(now, ctx.cut()), f.shift), ctx.cut());
    if (f.range === 'custom') { // tanggal terbalik ditukar, sama seperti di Reports
      const [from, to] = f.from && f.to && f.from > f.to ? [f.to, f.from] : [f.from, f.to];
      return { start: from || '0000-01-01', end: to || '9999-12-31' };
    }
    if (f.range === 'all') return { start: '0000-01-01', end: '9999-12-31' };
    if (f.range === 'year') return { start: now.slice(0, 4) + '-01-01', end: now };
    return { start: Ledger.addDays(now, 1 - Number(f.range)), end: now };
  }
  const nameOf = (list, id) => (list.find(x => x.id === id) || {}).name || '';
  const amountOf = text => Ledger.parseAmount(text.trim());

  function filter() {
    const db = ctx.db(), r = range(), q = f.q.trim().toLowerCase(), min = amountOf(f.min), max = amountOf(f.max);
    const kinds = new Map(Ledger.summaryTxs(db).map(t => [t.id, t.type]));
    const out = db.transactions.filter(t => {
      if (t.date < r.start || t.date > r.end) return false;
      // Filter pemasukan/pengeluaran mengikuti ringkasan: mutasi tabungan masuk ke filter Tabungan
      if (f.type && !(f.type === 'transfer' ? t.type === 'transfer' : kinds.get(t.id) === f.type)) return false;
      if (f.account && t.account_id !== f.account && t.to_account_id !== f.account) return false;
      if (f.category && t.category_id !== f.category) return false;
      if (min !== null && Math.abs(t.amount) < min) return false;
      if (max !== null && Math.abs(t.amount) > max) return false;
      if (!q) return true;
      const text = [t.vendor, t.note, nameOf(db.categories, t.category_id), nameOf(db.accounts, t.account_id), nameOf(db.accounts, t.to_account_id), ...(t.tags || []).map(x => '#' + x)].join(' ').toLowerCase();
      const digits = q.replace(/[.\s]|^rp/g, '');
      return text.includes(q) || (/^\d+$/.test(digits) && String(Math.abs(t.amount)).includes(digits));
    });
    const newest = (a, b) => b.date.localeCompare(a.date);
    const order = { new: newest, old: (a, b) => a.date.localeCompare(b.date), big: (a, b) => Math.abs(b.amount) - Math.abs(a.amount) || newest(a, b), small: (a, b) => Math.abs(a.amount) - Math.abs(b.amount) || newest(a, b) };
    return out.sort(order[f.sort]);
  }

  // Pengaruh satu transaksi ke saldo akun tertentu
  function flow(t, id) {
    if (t.type === 'transfer') return t.to_account_id === id ? t.amount : -t.amount;
    return t.type === 'expense' || t.type === 'save' ? -t.amount : t.amount;
  }

  function options() {
    const db = ctx.db();
    const fill = (id, first, list) => { $(id).replaceChildren(new Option(first, ''), ...list.map(([v, n]) => new Option(n, v))); };
    fill('fAccount', 'Semua akun', db.accounts.map(a => [a.id, a.name]));
  }

  function chips() {
    const db = ctx.db();
    const list = [['type', f.type && TYPES[f.type]], ['account', f.account && nameOf(db.accounts, f.account)], ['category', f.category && nameOf(db.categories, f.category)],
      ['min', amountOf(f.min) !== null && '≥ ' + rp(amountOf(f.min))], ['max', amountOf(f.max) !== null && '≤ ' + rp(amountOf(f.max))]].filter(x => x[1]);
    $('activeChips').replaceChildren(...list.map(([key, text]) => {
      const b = el('button', 'on', text + ' ✕'); b.type = 'button'; b.onclick = () => { f[key] = ''; limit = 100; render(); }; return b;
    }));
    const label = list.length ? `Filter (${list.length})` : 'Filter';
    Icons.label($('filterBtn'), 'funnel', label);
    $('filterBtn').classList.toggle('due', list.length > 0);
  }

  // ---------- pilih banyak untuk dihapus bersamaan (hanya baris yang sedang tampil)
  const visible = () => rows.slice(0, limit);
  function pickBar() {
    const on = !!pick, n = on ? pick.size : 0, all = on && n > 0 && n === visible().length;
    document.body.classList.toggle('picking', on); $('pickBar').classList.toggle('hide', !on); $('swipeHint').classList.toggle('hide', on);
    $('pickBtn').textContent = on ? 'Selesai' : 'Pilih'; $('pickBtn').classList.toggle('hide', !on && !rows.length);
    if (!on) return;
    $('pickCount').textContent = `${n} dipilih`; $('pickDel').textContent = n ? `Hapus (${n})` : 'Hapus'; $('pickDel').disabled = !n;
    $('pickAll').textContent = all ? 'Batal pilih semua' : `Pilih semua (${visible().length})`; $('pickAll').disabled = !rows.length;
  }
  function stopPick() { if (!pick) return; pick = null; pickBar(); }
  const togglePick = id => { pick.has(id) ? pick.delete(id) : pick.add(id); pickBar(); };
  $('pickBtn').onclick = () => { pick = pick ? null : new Set(); render(); };
  $('pickDone').onclick = () => { pick = null; render(); };
  $('pickAll').onclick = () => { const seen = visible(); pick = new Set(pick.size === seen.length ? [] : seen.map(t => t.id)); render(); };
  $('pickDel').onclick = async () => {
    const chosen = rows.filter(t => pick && pick.has(t.id)); if (!chosen.length) return;
    try { if (await ctx.remove(chosen)) { pick = null; render(); } } catch (e) { $('searchInfo').textContent = 'Gagal menghapus: ' + e.message; }
  };

  function render() {
    options();
    const db = ctx.db();
    if (f.account && !db.accounts.some(a => a.id === f.account)) f.account = '';
    if (f.category && !db.categories.some(c => c.id === f.category)) f.category = '';
    for (const [key, id] of Object.entries(FIELDS)) if ($(id) !== document.activeElement) $(id).value = f[key];
    [...$('rangeChips').children].forEach(b => { b.classList.toggle('on', b.dataset.v === f.range); b.setAttribute('aria-pressed', b.dataset.v === f.range); });
    $('customRange').classList.toggle('hide', f.range !== 'custom');
    const r = range();
    $('txNav').classList.toggle('hide', f.range !== 'period');
    const rangeText = f.range === 'all' ? 'Semua waktu' : f.range === 'custom' ? '' : `${fmt(r.start)} – ${fmt(r.end)}`;
    $('periodSlot').textContent = f.range === 'period' ? rangeText : '';
    $('range').textContent = f.range === 'period' ? '' : rangeText;
    $('txNext').disabled = f.shift >= 0;
    chips();
    if (document.activeElement !== catInput) catInput.value = nameOf(ctx.db().categories, f.category);
    catSuggest();
    rows = filter();
    const ids = new Set(rows.map(t => t.id)), summed = Ledger.summaryTxs(ctx.db()).filter(t => ids.has(t.id));
    const total = type => summed.filter(t => t.type === type).reduce((a, t) => a + t.amount, 0), income = total('income'), expense = total('expense');
    $('sumIn').textContent = rp(income); $('sumOut').textContent = rp(expense); $('sumNet').textContent = rp(income - expense); if (window.fitNums) window.fitNums();
    $('searchInfo').textContent = `${rows.length} transaksi`;
    // Rekap talangan kantor: yang menunggu dan yang sudah diganti, dengan tombol tandai sekaligus
    const recap = $('claimRecap'), claimOn = f.type === 'claim';
    recap.classList.toggle('hide', !claimOn);
    if (claimOn) {
      const pendingIds = new Set(Ledger.officePending(db.transactions).map(t => t.id));
      const pend = rows.filter(t => pendingIds.has(t.id)), paid = rows.filter(t => t.type === 'expense' && Ledger.isClaim(t) && !t.tags.includes('teman') && !pendingIds.has(t.id));
      const total = list => list.reduce((a, t) => a + t.amount, 0);
      const cell = (label, list) => { const d = el('div'); d.append(el('div', 'mute', label), el('div', 'num', `${list.length} transaksi · ${rp(total(list))}`)); return d; };
      const go = el('button', '', pend.length ? `Tandai ${pend.length} sudah dibayar kantor` : 'Tidak ada yang menunggu'); go.type = 'button'; go.disabled = !pend.length;
      go.onclick = () => ctx.markPaid(pend);
      const box = el('div', 'card'), grid = el('div', 'grid');
      grid.append(cell('Menunggu diganti kantor', pend), cell('Sudah diganti kantor', paid));
      box.append(grid, go); recap.replaceChildren(box);
    }
    $('txCsv').textContent = `⬇ Ekspor CSV (${rows.length})`; $('txCsv').disabled = !rows.length;

    const head = $('accountCard'), account = db.accounts.find(a => a.id === f.account);
    head.classList.toggle('hide', !account);
    if (account) {
      let inn = 0, out = 0;
      db.transactions.filter(t => (t.account_id === account.id || t.to_account_id === account.id) && t.date >= r.start && t.date <= r.end)
        .forEach(t => { const v = flow(t, account.id); if (v > 0) inn += v; else out -= v; });
      const title = el('div', 'accHead'); title.append(Brand.badge(account.name, true), el('b', '', account.name));
      const trio = el('div', 'trio');
      [['Saldo sekarang', Ledger.balances(db.accounts, db.transactions)[account.id], ''], ['Uang masuk', inn, 'in'], ['Uang keluar', out, 'out']].forEach(([n, v, c]) => {
        const box = el('div'); box.append(el('div', 'mute', n), el('div', 'num ' + c, rp(v))); trio.append(box);
      });
      head.replaceChildren(title, trio);
    }

    // Yang tidak tampil lagi karena filter tidak ikut terpilih
    if (pick) { const seen = new Set(visible().map(t => t.id)); pick = new Set([...pick].filter(id => seen.has(id))); }
    pickBar();
    const shown = visible(), byDay = f.sort === 'new' || f.sort === 'old', nodes = [];
    let day = '';
    shown.forEach(t => {
      if (byDay && t.date !== day) {
        day = t.date;
        const net = rows.filter(x => x.date === day).reduce((a, x) => a + (Ledger.isClaim(x) ? 0 : x.type === 'income' ? x.amount : x.type === 'expense' ? -x.amount : 0), 0);
        const line = el('div', 'dayHead'); line.append(el('span', '', fmt(day, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })), el('span', 'num', net ? (net > 0 ? '+' : '') + rp(net) : ''));
        nodes.push(line);
      }
      nodes.push(ctx.row(t, { date: !byDay, pick, toggle: togglePick }));
    });
    if (rows.length > limit) { const more = el('button', '', `Tampilkan ${Math.min(100, rows.length - limit)} lagi`); more.type = 'button'; more.onclick = () => { limit += 100; render(); }; nodes.push(more); }
    $('list').replaceChildren(...(nodes.length ? nodes : [el('p', 'mute', 'Tidak ada transaksi yang cocok.')]));
  }

  $('rangeChips').replaceChildren(...RANGES.map(([v, name]) => {
    const b = el('button', '', name); b.type = 'button'; b.dataset.v = v;
    b.onclick = () => {
      if (v === 'custom' && f.range !== 'custom') { const r = range(); f.from = r.start > '0000-01-01' ? r.start : ''; f.to = r.end < '9999' ? r.end : ''; }
      f.range = v; f.shift = 0; limit = 100; render();
    };
    return b;
  }));
  const catInput = $('fCatQ');
  function usedCats() {
    const db = ctx.db(), used = new Set(db.transactions.map(t => t.category_id));
    return db.categories.filter(c => used.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  }
  function catSuggest() {
    const box = $('catSuggest');
    if (document.activeElement !== catInput) { box.replaceChildren(); return; }
    const q = catInput.value.trim().toLowerCase();
    const list = usedCats().filter(c => c.name.toLowerCase().includes(q)).slice(0, 12);
    box.replaceChildren(...(list.length ? list.map(c => {
      const b = el('button', '', c.name + (c.kind === 'income' ? ' · masuk' : ' · keluar'));
      b.type = 'button'; b.onmousedown = e => e.preventDefault(); b.onclick = () => pickCat(c.id); return b;
    }) : [el('span', 'mute', 'Tidak ada kategori cocok')]));
  }
  function pickCat(id) { f.category = id; catInput.value = nameOf(ctx.db().categories, id); catInput.blur(); limit = 100; render(); }
  catInput.oninput = () => { f.category = ''; limit = 100; render(); };
  catInput.onblur = () => {
    const typed = catInput.value.trim().toLowerCase(), was = f.category, shown = catInput.value;
    const hit = usedCats().find(c => c.name.toLowerCase() === typed);
    if (hit) f.category = hit.id; else if (!typed) f.category = ''; else if (!f.category) catInput.value = '';
    catInput.value = nameOf(ctx.db().categories, f.category);
    if (f.category !== was || catInput.value !== shown) render(); else catSuggest();
  };
  for (const [key, id] of Object.entries(FIELDS)) $(id).oninput = $(id).onchange = () => { if (f[key] === $(id).value) return; f[key] = $(id).value; limit = 100; render(); }; // tanpa perubahan tidak digambar ulang, supaya ketukan pertama tidak hilang
  $('txPrev').onclick = () => { f.shift--; limit = 100; render(); };
  $('txNext').onclick = () => { if (f.shift < 0) { f.shift++; limit = 100; render(); } };
  $('filterBtn').onclick = () => { const open = $('filterBox').classList.toggle('hide'); $('filterBtn').setAttribute('aria-expanded', !open); };
  $('fReset').onclick = () => { f = EMPTY(); limit = 100; render(); };
  $('txCsv').onclick = () => ctx.exportCsv(rows);
  return { render, stopPick, open: preset => { pick = null; f = Object.assign(EMPTY(), preset); limit = 100; $('filterBox').classList.add('hide'); } };
};
