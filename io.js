// Impor (CSV, Excel, cadangan) dan ekspor, untuk pindahan dari Finku.
window.DataIO = function (ctx) {
  const { $, el, rp } = ctx;
  const db = () => ctx.db();

  // ---------- membaca berkas
  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, '');
    const first = text.split('\n')[0], count = d => first.split(d).length - 1;
    const sep = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
      else if (c === '"' && !cell) quoted = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  // .xlsx adalah zip berisi XML; cukup baca lembar pertama
  async function parseXLSX(buffer) {
    const view = new DataView(buffer), bytes = new Uint8Array(buffer), files = {};
    let end = bytes.length - 22; while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('Berkas Excel tidak terbaca');
    for (let i = 0, p = view.getUint32(end + 16, true); i < view.getUint16(end + 10, true); i++) {
      const nameLen = view.getUint16(p + 28, true), local = view.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      files[name] = { method: view.getUint16(p + 10, true), data: bytes.subarray(start, start + view.getUint32(p + 20, true)) };
      p += 46 + nameLen + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
    }
    const xml = async name => {
      const f = files[name]; if (!f) return null;
      const stream = f.method ? new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw')) : new Blob([f.data]).stream();
      return new DOMParser().parseFromString(await new Response(stream).text(), 'application/xml');
    };
    const all = (node, tag) => [...node.getElementsByTagNameNS('*', tag)];
    const strings = await xml('xl/sharedStrings.xml'), shared = strings ? all(strings, 'si').map(si => all(si, 't').map(t => t.textContent).join('')) : [];
    const styles = await xml('xl/styles.xml'), dateStyle = [];
    if (styles) {
      const custom = {}; all(styles, 'numFmt').forEach(f => { custom[f.getAttribute('numFmtId')] = /[dy]/i.test(f.getAttribute('formatCode').replace(/\[[^\]]*\]|"[^"]*"/g, '')); });
      const xfs = all(styles, 'cellXfs')[0];
      if (xfs) all(xfs, 'xf').forEach(x => { const id = Number(x.getAttribute('numFmtId')); dateStyle.push((id >= 14 && id <= 22) || !!custom[id]); });
    }
    const sheet = await xml(Object.keys(files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0]);
    if (!sheet) throw new Error('Lembar kerja tidak ditemukan');
    return all(sheet, 'row').map(r => {
      const out = [];
      all(r, 'c').forEach(c => {
        const col = [...(c.getAttribute('r') || '').replace(/\d/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const type = c.getAttribute('t'), v = (all(c, 'v')[0] || {}).textContent;
        let value = type === 's' ? shared[Number(v)] : type === 'inlineStr' ? all(c, 't').map(t => t.textContent).join('') : v || '';
        if (!type && v && dateStyle[Number(c.getAttribute('s'))]) value = new Date(Math.round((Number(v) - 25569) * 864e5)).toISOString().slice(0, 10);
        out[col < 0 ? out.length : col] = value;
      });
      return Array.from(out, x => x === undefined ? '' : x);
    });
  }

  // ---------- menafsirkan isi
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may|mei', 'jun', 'jul', 'aug|agu|ags', 'sep', 'oct|okt', 'nov|nop', 'dec|des'];
  function parseDate(text) {
    const s = String(text).trim().toLowerCase(); let y, m, d, x;
    if ((x = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) [, y, m, d] = x;
    else if ((x = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/))) [, d, m, y] = x;
    else if ((x = s.match(/(\d{1,2})[\s-]+([a-z]+)[\s,-]+(\d{2,4})/))) { d = x[1]; y = x[3]; m = MONTHS.findIndex(r => new RegExp('^(' + r + ')').test(x[2])) + 1; }
    else if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Math.round((Math.floor(Number(s)) - 25569) * 864e5)).toISOString().slice(0, 10);
    else return null;
    y = Number(y); m = Number(m); d = Number(d); if (y < 100) y += 2000;
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
  }
  function parseNumber(text) {
    let s = String(text).replace(/rp|idr|\s/gi, ''); if (!s) return null;
    const neg = /^-|^\(.*\)$|-$/.test(s); s = s.replace(/[()+-]/g, '');
    const dot = s.lastIndexOf('.'), comma = s.lastIndexOf(',');
    if (dot >= 0 && comma >= 0) s = dot > comma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
    else s = s.replace(',', '.');
    const n = Math.round(Number(s)); return /^\d+(\.\d+)?$/.test(s) ? (neg ? -n : n) : null;
  }
  const FIELDS = [
    ['date', 'Tanggal', /tanggal|date|waktu/], ['amount', 'Nominal', /^(nominal|jumlah|amount|total|nilai)/], ['incomeAmount', 'Kolom pemasukan', /^(pemasukan|income|kredit|credit)$/],
    ['expenseAmount', 'Kolom pengeluaran', /^(pengeluaran|expense|debit)$/], ['type', 'Jenis', /jenis|tipe|type|arus/], ['category', 'Kategori', /kategori|category/],
    ['to', 'Ke akun', /ke akun|tujuan|destination|to account|to wallet/], ['account', 'Akun', /akun|dompet|rekening|account|wallet|sumber|bank/],
    ['vendor', 'Deskripsi', /deskripsi|description|vendor|merchant|nama|judul|title|keterangan/], ['note', 'Catatan', /catatan|note|memo/], ['tags', 'Tag', /tag|label/]
  ];
  function guess(header) {
    const map = {}, used = new Set();
    FIELDS.forEach(([key, , re]) => {
      const i = header.findIndex((h, j) => !used.has(j) && re.test(String(h).trim().toLowerCase()));
      if (i >= 0) { map[key] = i; used.add(i); }
    });
    return map;
  }
  const clean = v => String(v === undefined ? '' : v).trim().replace(/^'(?=[=+\-@])/, '');

  // Ubah baris menjadi transaksi (akun dan kategori masih berupa nama)
  function interpret(rows, map) {
    const get = (r, k) => map[k] === undefined ? '' : clean(r[map[k]]);
    const signed = rows.some(r => (parseNumber(get(r, 'amount')) || 0) < 0);
    return rows.map(r => {
      const date = parseDate(get(r, 'date'));
      let amount = parseNumber(get(r, 'amount')), kind = get(r, 'type').toLowerCase(), type;
      const inc = parseNumber(get(r, 'incomeAmount')), exp = parseNumber(get(r, 'expenseAmount'));
      if (!amount && inc) { amount = inc; type = 'income'; }
      if (!amount && exp) { amount = exp; type = 'expense'; }
      if (/transfer|pindah/.test(kind)) type = 'transfer';
      else if (/adjust|penyesuaian/.test(kind)) type = 'adjust';
      else if (/tabung|saving/.test(kind)) type = 'save';
      else if (/income|pemasukan|masuk|kredit|credit|^in$/.test(kind)) type = 'income';
      else if (/expense|pengeluaran|keluar|debit|^out$/.test(kind)) type = 'expense';
      if (!type) type = signed && amount > 0 ? 'income' : 'expense';
      if (!date || !amount) return null;
      return { date, type, amount: type === 'adjust' || type === 'save' ? amount : Math.abs(amount), account: get(r, 'account'), to: get(r, 'to'), category: get(r, 'category'),
        vendor: get(r, 'vendor'), note: get(r, 'note'), tags: get(r, 'tags').split(/[,;|]/).map(x => x.trim().replace(/^#/, '').toLowerCase()).filter(Boolean) };
    });
  }

  // ---------- pratinjau dan impor
  let header = [], rows = [], map = {};
  const lower = s => String(s || '').trim().toLowerCase();
  const sig = (date, type, amount, account, vendor) => [date, type, amount, lower(account), lower(vendor)].join('|');
  function plan() {
    const fallback = $('ioAccount').value;
    const fallbackName = (db().accounts.find(a => a.id === fallback) || {}).name;
    const name = (list, id) => (list.find(x => x.id === id) || {}).name;
    const have = new Map();
    db().transactions.forEach(t => { const k = sig(t.date, t.type, t.amount, name(db().accounts, t.account_id), t.vendor); have.set(k, (have.get(k) || 0) + 1); });
    const all = interpret(rows, map), good = [], accounts = new Set(), cats = new Map(); let dup = 0, bad = 0, skip = 0;
    all.forEach(t => {
      if (!t) return void bad++;
      t.account = t.account || fallbackName;
      if (t.type === 'save' || (t.type === 'transfer' && (!t.to || lower(t.to) === lower(t.account)))) return void skip++;
      const k = sig(t.date, t.type, t.amount, t.account, t.vendor);
      if (have.get(k)) { have.set(k, have.get(k) - 1); return void dup++; }
      [t.account, t.type === 'transfer' ? t.to : ''].forEach(a => { if (a && !db().accounts.some(x => lower(x.name) === lower(a))) accounts.add(a); });
      if (t.type === 'income' || t.type === 'expense') {
        t.category = t.category || (t.type === 'income' ? 'Additional Income' : 'Others');
        if (!db().categories.some(c => c.kind === t.type && lower(c.name) === lower(t.category))) cats.set(t.type + ':' + lower(t.category), { name: t.category, kind: t.type });
      }
      good.push(t);
    });
    return { good, dup, bad, skip, accounts: [...accounts], cats: [...cats.values()] };
  }
  function preview() {
    const p = plan(), box = $('ioPreview'), line = text => el('div', 'mute', text);
    const sample = p.good.slice(0, 4).map(t => { const r = el('div', 'line'); r.append(el('div', 'mute', `${t.date} · ${t.account} · ${t.vendor || t.category || t.type}`), el('div', 'num', (t.type === 'income' ? '+' : '') + rp(t.amount))); return r; });
    box.replaceChildren(el('b', '', `${p.good.length} transaksi siap diimpor`), ...sample,
      line(`${p.dup} sudah ada (dilewati) · ${p.bad} baris tidak terbaca${p.skip ? ` · ${p.skip} transfer/tabungan tanpa tujuan dilewati` : ''}`),
      ...(p.accounts.length ? [line('Akun baru: ' + p.accounts.join(', '))] : []), ...(p.cats.length ? [line('Kategori baru: ' + p.cats.map(c => c.name).join(', '))] : []));
    $('ioGo').textContent = `Impor ${p.good.length} transaksi`; $('ioGo').disabled = !p.good.length || map.date === undefined;
  }
  function mapping() {
    $('ioMap').replaceChildren(...FIELDS.map(([key, label]) => {
      const wrap = el('label', '', label), s = document.createElement('select');
      s.append(new Option('—', ''), ...header.map((h, i) => new Option(h || `Kolom ${i + 1}`, i)));
      s.value = map[key] === undefined ? '' : map[key]; s.dataset.field = key;
      s.onchange = () => { if (s.value === '') delete map[key]; else map[key] = Number(s.value); preview(); };
      wrap.append(s); return wrap;
    }));
  }
  async function read(file) {
    $('ioMsg').textContent = ''; $('ioStep').classList.add('hide'); $('ioRestore').classList.add('hide');
    try {
      if (/\.json$/i.test(file.name)) return void offerRestore(JSON.parse(await file.text()));
      const table = /\.xlsx$/i.test(file.name) ? await parseXLSX(await file.arrayBuffer()) : parseCSV(await file.text());
      const filled = table.filter(r => r.some(c => String(c).trim()));
      // Baris judul bisa tidak di urutan pertama
      const at = filled.findIndex(r => guess(r).date !== undefined);
      if (filled.length < 2) throw new Error('Berkas kosong');
      header = filled[Math.max(at, 0)].map(String); rows = filled.slice(Math.max(at, 0) + 1); map = guess(header);
      const keep = $('ioAccount').value; ctx.opt($('ioAccount'), db().accounts); if (keep) $('ioAccount').value = keep;
      mapping(); $('ioStep').classList.remove('hide'); preview();
      if (map.date === undefined) $('ioMsg').textContent = 'Pilih kolom tanggal dan nominal di bawah.';
    } catch (e) { console.error(e); $('ioMsg').textContent = 'Gagal membaca berkas: ' + e.message; }
    finally { $('ioFile').value = ''; }
  }
  async function run() {
    $('ioGo').disabled = true; $('ioMsg').textContent = 'Mengimpor…';
    try {
      const p = plan(), store = ctx.store();
      for (const name of p.accounts) await store.addAccount({ name: name.slice(0, 30), opening: 0, sort: Math.max(0, ...db().accounts.map(a => a.sort || 0)) + 1 });
      for (const c of p.cats) await store.addCategory({ name: c.name.slice(0, 40), kind: c.kind, grp: c.kind === 'income' ? c.name : 'Others', sort: 999 });
      const acc = n => (db().accounts.find(a => lower(a.name) === lower(n.slice(0, 30))) || {}).id;
      const cat = t => (db().categories.find(c => c.kind === t.type && lower(c.name) === lower(t.category.slice(0, 40))) || {}).id;
      const list = p.good.map(t => ({ id: crypto.randomUUID(), date: t.date, type: t.type, account_id: acc(t.account), to_account_id: t.type === 'transfer' ? acc(t.to) : null,
        amount: t.amount, category_id: t.type === 'income' || t.type === 'expense' ? cat(t) : null, vendor: t.vendor, note: t.note, tags: t.tags }));
      await store.saveMany(list);
      $('ioStep').classList.add('hide'); $('ioMsg').textContent = `${list.length} transaksi masuk. Bila saldo belum cocok: tombol + → Sesuaikan.`;
      const newest = list.reduce((a, t) => t.date > a ? t.date : a, '');
      ctx.changed(newest);
      ctx.toast(`${list.length} transaksi diimpor`, () => store.removeMany(list.map(t => t.id)));
    } catch (e) { $('ioMsg').textContent = 'Gagal mengimpor: ' + e.message; $('ioGo').disabled = false; }
  }
  // Catatan rusak di cadangan dilewati supaya tidak merusak hitungan
  function tidy(data) {
    const day = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && parseDate(d) === d, num = v => typeof v === 'number' && Number.isFinite(v) && Math.round(v) !== 0;
    const out = { ...data }, arr = k => Array.isArray(data[k]) ? data[k].filter(x => x && typeof x === 'object') : [];
    out.accounts = arr('accounts').filter(a => a.id && a.name).map(a => ({ ...a, opening: Number(a.opening) || 0 }));
    out.categories = arr('categories').filter(c => c.id && c.name && c.kind);
    if (!out.accounts.length) throw new Error('Cadangan ini tidak memuat akun');
    const acc = new Set(out.accounts.map(a => a.id)), cat = new Set(out.categories.map(c => c.id)), other = kind => (out.categories.find(c => c.kind === kind && /^(Others|Additional Income)$/.test(c.name)) || out.categories.find(c => c.kind === kind) || {}).id || null;
    out.transactions = arr('transactions').filter(t => t.id && ['expense', 'income', 'transfer', 'adjust', 'save'].includes(t.type) && day(t.date) && num(t.amount) && acc.has(t.account_id) && (t.type !== 'transfer' || acc.has(t.to_account_id)))
      .map(t => ({ ...t, amount: Math.round(t.amount), category_id: t.type !== 'expense' && t.type !== 'income' ? t.category_id || null : cat.has(t.category_id) ? t.category_id : other(t.type) }));
    out.bills = arr('bills').filter(b => b.id && b.name && num(b.amount) && day(b.due));
    out.budgets = arr('budgets').filter(b => b.id && b.scope && num(b.amount)); out.goals = arr('goals').filter(g => g.id && g.name);
    const skipped = ['transactions', 'accounts', 'categories', 'bills', 'budgets', 'goals'].reduce((n, k) => n + (Array.isArray(data[k]) ? data[k].length - out[k].length : 0), 0);
    return { data: out, skipped };
  }
  function offerRestore(data) {
    if (!data || !['accounts', 'categories', 'transactions'].every(k => Array.isArray(data[k]))) throw new Error('Bukan cadangan Arivo');
    if (!ctx.local) throw new Error('Pemulihan cadangan hanya untuk mode demo');
    const checked = tidy(data); data = checked.data;
    if (checked.skipped) $('ioMsg').textContent = `${checked.skipped} catatan di cadangan ini rusak dan akan dilewati.`;
    $('ioRestore').classList.remove('hide'); $('ioRestore').textContent = `Ganti semua data dengan cadangan (${data.transactions.length} transaksi)`;
    $('ioRestore').onclick = () => {
      if (!$('ioRestore').dataset.sure) { $('ioRestore').dataset.sure = '1'; return void ($('ioRestore').textContent = 'Ketuk lagi: data sekarang akan diganti'); }
      ctx.restore(data);
    };
    delete $('ioRestore').dataset.sure;
  }

  // ---------- ekspor
  const safe = v => { let s = String(v === null || v === undefined ? '' : v); if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s; return /[",;\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function csv(rows) {
    const name = (list, id) => (list.find(x => x.id === id) || {}).name || '';
    const TYPE = { expense: 'Pengeluaran', income: 'Pemasukan', transfer: 'Transfer', save: 'Tabungan', adjust: 'Penyesuaian' };
    const lines = [...(rows || db().transactions)].sort((a, b) => a.date.localeCompare(b.date)).map(t => [t.date, TYPE[t.type], name(db().categories, t.category_id), name(db().accounts, t.account_id), name(db().accounts, t.to_account_id), t.vendor, t.note, (t.tags || []).join('|'), t.amount].map(safe).join(','));
    return ['Tanggal,Jenis,Kategori,Akun,Ke akun,Deskripsi,Catatan,Tag,Nominal', ...lines].join('\r\n');
  }
  async function save(filename, text, type) {
    $('ioMsg').textContent = '';
    try {
      const downloads = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
      if (downloads) await downloads.save({ filename, data: new Blob([text], { type }) });
      else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = filename;
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      $('ioMsg').textContent = `Berkas ${filename} disiapkan.`; return true;
    } catch (e) { $('ioMsg').textContent = 'Unduhan dibatalkan atau tidak didukung di sini.'; return false; }
  }
  $('ioCsv').onclick = () => save(`arivo-${ctx.today()}.csv`, '\uFEFF' + csv(), 'text/csv');
  $('ioBackup').onclick = () => save(`arivo-cadangan-${ctx.today()}.json`, JSON.stringify(db()), 'application/json');
  const exportRows = async rows => ctx.toast(await save(`arivo-transaksi-${ctx.today()}.csv`, '\uFEFF' + csv(rows), 'text/csv') ? `${rows.length} transaksi diekspor` : 'Ekspor tidak didukung di sini.');

  const open = on => { $('ioSheet').classList.toggle('hide', !on); if (on) { $('ioMsg').textContent = ''; $('ioStep').classList.add('hide'); $('ioRestore').classList.add('hide'); } };
  $('ioBtn').onclick = () => open(true);
  $('ioClose').onclick = () => open(false);
  $('ioSheet').onclick = ev => { if (ev.target === $('ioSheet')) open(false); };
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') open(false); });
  $('ioPick').onclick = () => $('ioFile').click();
  $('ioFile').onchange = () => { if ($('ioFile').files[0]) read($('ioFile').files[0]); };
  $('ioAccount').onchange = preview;
  $('ioGo').onclick = run;

  return { csv, parseCSV, parseXLSX, parseDate, parseNumber, interpret, exportRows, save };
};
