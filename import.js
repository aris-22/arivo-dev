// Baca screenshot di perangkat (tidak diunggah ke mana pun), tampilkan draf, simpan sekaligus.
window.Importer = function (ctx) {
  const { $, el } = ctx;
  const KEY = 'bukukas-drafts', METHODS = 'bukukas-methods', ALIASES = 'bukukas-aliases';
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* penuh atau diblokir */ } };
  let list = load(KEY, []), worker = null;
  const say = t => $('importMsg').textContent = $('sheetMsg').textContent = t;
  const show = open => { $('draftSheet').classList.toggle('hide', !open); document.body.style.overflow = open ? 'hidden' : ''; };
  const script = src => new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(new Error('gagal memuat ' + src)); document.head.append(s); });
  const url = p => new URL(p, location.href).href;

  async function engine() {
    if (worker) return worker;
    say('Menyiapkan pembaca teks (pertama kali agak lama)…');
    if (!window.Tesseract) await script('vendor/tesseract.min.js');
    if (!window.ENG_DATA) await script('vendor/eng.js');
    const data = Uint8Array.from(atob(window.ENG_DATA), c => c.charCodeAt(0));
    worker = await Tesseract.createWorker([{ code: 'eng', data }], 1, { workerPath: url('vendor/worker.min.js'), corePath: url('vendor/core.js'), workerBlobURL: false, cacheMethod: 'none', gzip: true });
    await worker.setParameters({ tessedit_pageseg_mode: '11' }); // teks tersebar
    return worker;
  }
  // Abu-abu, dibalik kalau layar gelap, lebar disamakan
  async function prepare(file) {
    const img = new Image(), src = URL.createObjectURL(file);
    try { img.src = src; await img.decode(); } finally { URL.revokeObjectURL(src); }
    const c = document.createElement('canvas'); c.width = 1242; c.height = Math.round(img.height * 1242 / img.width);
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height), a = px.data; let sum = 0;
    for (let i = 0; i < a.length; i += 4) sum += a[i] = .299 * a[i] + .587 * a[i + 1] + .114 * a[i + 2];
    const dark = sum / (a.length / 4) < 128;
    for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = dark ? 255 - a[i] : a[i];
    g.putImageData(px, 0, 0);
    return c;
  }
  async function read(files) {
    $('shotBtn').disabled = true;
    try {
      const w = await engine(), groups = [], cards = []; let missed = 0;
      for (let i = 0; i < files.length; i++) {
        say(`Membaca screenshot ${i + 1} dari ${files.length}…`);
        const canvas = await prepare(files[i]);
        const { data } = await w.recognize(canvas, {}, { blocks: true });
        const words = (data.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines).flatMap(l => l.words).map(x => ({ text: x.text, ...x.bbox }));
        words.width = canvas.width;
        if (Livin.matches(words)) cards.push(Livin.history(words, canvas.width));
        else {
          // Pola GoPay dipakai kecuali pembaca umum menemukan jauh lebih banyak transaksi
          const go = GoPay.history(words, canvas.width), any = Generic.history(words), rows = any.length > go.length * 2 ? any : go, left = rows.map(r => r.amount);
          Generic.amounts(words).forEach(a => { const at = left.indexOf(a); if (at >= 0) left.splice(at, 1); else missed++; });
          groups.push(rows);
        }
      }
      if (cards.length) await ctx.ensureCard();
      const db = ctx.db(), known = { accounts: db.accounts, categories: db.categories, transactions: db.transactions, past: ctx.history(), methods: load(METHODS, {}), aliases: load(ALIASES, {}) };
      list = [...(groups.length ? GoPay.drafts(GoPay.merge(groups), known) : []), ...(cards.length ? Livin.drafts(Livin.merge(cards), known) : [])];
      say(list.length ? `${list.length} draf terbaca. Cek dulu, lalu simpan.${missed ? ` ${missed} nominal lain di gambar tidak dijadikan draf, bandingkan dengan screenshot-nya.` : ''}` : 'Tidak ada transaksi terbaca. Pakai screenshot halaman Riwayat yang utuh.');
      keep(KEY, list); render(); show(list.length > 0);
    } catch (e) { console.error(e); say('Gagal membaca: ' + (e && e.message || e)); }
    finally { $('shotBtn').disabled = false; $('shots').value = ''; }
  }

  function field(tag, value, label, on, type) {
    const i = document.createElement(tag); if (type) i.type = type; i.value = value; i.setAttribute('aria-label', label); i.onchange = () => { on(i.value); keep(KEY, list); total(); }; return i;
  }
  const rupiah = i => (i.inputMode = 'numeric', i);
  function select(rows, value, label, on) {
    const s = document.createElement('select'); s.append(...rows.map(([v, t]) => new Option(t, v))); s.value = value; s.setAttribute('aria-label', label); s.onchange = () => { on(s.value); keep(KEY, list); render(); }; return s;
  }
  const take = gone => { list = list.filter(x => !gone.includes(x)); keep(KEY, list); render(); };
  // Draf yang arah, nominal, dan tanggalnya (selisih maksimal 3 hari) sama dengan mutasi patungan
  const near = (a, b) => Math.abs(Ledger.daysBetween(a, b)) <= 3;
  function match(lines, date) {
    const hit = [];
    lines.forEach(l => { const x = list.find(d => !hit.includes(d) && d.server && d.account_id === l.account && d.amount === Math.abs(l.amount) && (d.type === 'income') === (l.amount > 0) && near(d.date, date)); if (x) hit.push(x); });
    return hit;
  }
  function total() {
    const n = list.filter(x => x.on).length;
    $('draftSave').textContent = `Simpan ${n} transaksi`; $('draftSave').disabled = !n;
  }
  function render() {
    const db = ctx.db(), top = $('draftList').scrollTop;
    $('draftOpen').classList.toggle('hide', !list.length);
    $('draftOpen').textContent = `📝 ${list.length} draf menunggu, buka`;
    $('draftLine').classList.toggle('hide', !list.length); $('draftLine').firstChild.textContent = `${list.length} draf menunggu`; $('fab').dataset.n = list.length;
    $('draftDrop').textContent = 'Buang semua';
    if (!list.length) show(false);
    $('draftList').replaceChildren(...list.map(x => {
      const card = el('div', 'draft' + (x.on ? '' : ' off')), top = el('div', 'searchRow'), check = document.createElement('input');
      check.type = 'checkbox'; check.checked = x.on; check.setAttribute('aria-label', 'Ikut disimpan'); check.onchange = () => { x.on = check.checked; card.classList.toggle('off', !x.on); keep(KEY, list); total(); };
      top.append(check, field('input', x.vendor, 'Nama', v => x.vendor = v), rupiah(field('input', x.amount.toLocaleString('id-ID'), 'Nominal', v => x.amount = Ledger.parseAmount(v) || x.amount)));
      const mid = el('div', 'searchRow');
      mid.append(field('input', x.date, 'Tanggal', v => x.date = v, 'date'), select([['expense', 'Keluar'], ['income', 'Masuk'], ['transfer', 'Transfer']], x.type, 'Jenis', v => {
        x.type = v; x.category_id = null; x.to_account_id = null; // kategori dipilih sendiri
        if (v === 'transfer') x.to_account_id = (db.accounts.find(a => a.id !== x.account_id) || {}).id;
      }));
      const accounts = db.accounts.map(a => [a.id, a.name]);
      const low = el('div', 'searchRow');
      low.append(ctx.pilih.account(select(accounts, x.account_id, 'Akun', v => x.account_id = v), 'Account'), ...(x.type === 'transfer' ? [ctx.pilih.account(select(accounts, x.to_account_id, 'Ke akun', v => x.to_account_id = v), 'To Account')] : []));
      card.append(top, mid, low);
      if (x.type !== 'transfer') card.append(ctx.pilih.attach(select(db.categories.filter(c => c.kind === x.type && (!c.hidden || c.id === x.category_id)).map(c => [c.id, c.name]), x.category_id, 'Kategori', v => x.category_id = v),
        { title: 'Category', item: ctx.pilih.cat, freq: true, top: rows => ctx.pilih.often(rows, t => t.type === x.type ? 1 : 0) }));
      const hints = (x.hints || []).filter(h => db.categories.some(c => c.id === h.category_id && c.kind === x.type));
      if (x.learned) card.append(el('div', 'mute', '✓ Diisi sesuai pilihan Anda sebelumnya'));
      if (hints.length) {
        const row = el('div', 'chips');
        hints.forEach(h => {
          const on = x.vendor === h.vendor && x.category_id === h.category_id, b = el('button', 'chip' + (on ? ' picked' : ''));
          b.type = 'button'; b.setAttribute('aria-pressed', on);
          b.append(el('span', '', `${h.vendor} · ${db.categories.find(c => c.id === h.category_id).name}`), el('span', 'mute', h.named ? `${h.count}× · biasanya Rp${window.PRIVATE ? '•••' : h.median.toLocaleString('id-ID')}` : `${h.count}× · nominal sering sama`));
          b.onclick = () => { x.vendor = h.vendor; x.category_id = h.category_id; keep(KEY, list); render(); };
          row.append(b);
        });
        card.append(el('div', 'mute', 'Saran dari riwayat:'), row);
      }
      if (x.why) card.append(el('div', 'near', x.why));
      const payers = x.type === 'income' ? Ledger.friendMatches(db.transactions, x).slice(0, 3) : [];
      if (payers.length) card.append(el('div', 'near', `Mungkin bayaran patungan dari ${[...new Set(payers.map(t => t.vendor))].join(' atau ')}. Kalau disimpan biasa, terhitung pemasukan.`));
      const acts = el('div', 'searchRow draftActs'), act = (text, run) => { const b = el('button', 'mini', text); b.type = 'button'; b.onclick = run; acts.append(b); };
      if (x.type === 'expense') act('👥 Patungan', () => { show(false); ctx.split({ draft: x, amount: x.amount, date: x.date, vendor: x.vendor, category_id: x.category_id, account_id: x.account_id }); });
      payers.forEach(t => act(`👥 Bayaran dari ${t.vendor}${payers.filter(o => o.vendor === t.vendor).length > 1 ? `, ${ctx.dmy(t.date)}` : ''}`, async () => {
        const msg = await ctx.settle(t.id, x).catch(e => 'Gagal menyimpan: ' + e.message); if (msg) { render(); say(msg); }
      }));
      if (!x.on) act('Buang draf ini', () => { if (x.server) ctx.discard([x.source]); take([x]); });
      if (acts.children.length) card.append(acts);
      return card;
    }));
    $('draftList').scrollTop = top;
    total();
  }
  $('shotBtn').onclick = () => $('shots').click();
  $('shots').onchange = () => { const files = [...$('shots').files]; if (files.length) read(files); };
  $('draftLine').onclick = () => { if (document.activeElement) document.activeElement.blur(); render(); show(true); };
  $('draftOpen').onclick = () => { render(); show(true); };
  $('draftClose').onclick = () => show(false);
  $('draftSheet').onclick = ev => { if (ev.target === $('draftSheet')) show(false); };
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') show(false); });
  $('draftDrop').onclick = () => {
    if ($('draftDrop').textContent !== 'Yakin buang?') return void ($('draftDrop').textContent = 'Yakin buang?');
    ctx.discard(list.filter(x => x.server).map(x => x.source));
    list = []; keep(KEY, list); say(''); render();
  };
  $('draftSave').onclick = async () => {
    ctx.store().fresh();
    const used = new Set(ctx.db().transactions.flatMap(t => String(t.source || '').split(' ')).filter(Boolean)), twice = x => x.server && String(x.source).split(' ').some(s => used.has(s));
    list = list.filter(x => !twice(x)); // sudah disimpan dari tab atau perangkat lain
    const chosen = list.filter(x => x.on);
    if (!chosen.length) { keep(KEY, list); say('Draf ini sudah tersimpan.'); return render(); }
    const db = ctx.db(), has = (l, id) => l.some(r => r.id === id);
    const bare = chosen.find(x => x.type !== 'transfer' && !x.category_id); if (bare) return say(`Pilih kategori untuk ${bare.vendor || 'draf yang masih kosong'}.`);
    if (chosen.some(x => !has(db.accounts, x.account_id) || (x.type === 'transfer' ? !has(db.accounts, x.to_account_id) : !has(db.categories, x.category_id)))) return say('Ada akun atau kategori yang sudah dihapus. Pilih ulang.');
    if (chosen.some(x => !x.date || (x.type === 'transfer' && x.account_id === x.to_account_id))) return say('Lengkapi tanggal, dan akun transfer harus berbeda.');
    if (chosen.some(x => !(x.amount > 0))) return say('Isi nominal yang masih kosong.');
    $('draftSave').disabled = true;
    const methods = load(METHODS, {}), aliases = load(ALIASES, {});
    try {
      for (const x of chosen) {
        await ctx.store().save({ date: x.date, type: x.type, account_id: x.account_id, to_account_id: x.type === 'transfer' ? x.to_account_id : null, category_id: x.type === 'transfer' ? null : x.category_id, vendor: x.vendor, note: x.server ? x.note : x.note || 'Impor GoPay', amount: x.amount, ...(x.source ? { source: x.source, merchant: x.merchant || '' } : {}) });
        if (x.method) methods[x.method] = x.account_id;
        if (x.raw && x.category_id) { aliases[x.raw.toLowerCase()] = { vendor: x.vendor, category_id: x.category_id }; keep(ALIASES, aliases); }
        list.splice(list.indexOf(x), 1); keep(KEY, list);
      }
      keep(KEY, list); keep(METHODS, methods); say(`${chosen.length} transaksi tersimpan.`);
    } catch (e) { say('Gagal menyimpan: ' + e.message); }
    render(); ctx.refresh(chosen.map(x => x.date).sort().pop());
    if (ctx.saved && chosen.every(x => !list.includes(x))) { show(false); ctx.saved(chosen.length, list.length); }
  };
  render();
  return {
    match, take, put(drafts) { list = drafts.filter(x => !list.includes(x)).concat(list); keep(KEY, list); render(); },
    // Tab lain bisa sudah menyimpan atau membuang draf yang sama
    reload() { const now = load(KEY, []); if ($('draftSheet').classList.contains('hide') && JSON.stringify(now) !== JSON.stringify(list)) { list = now; render(); } },
    // Draf dari server (email bank); daftar server menggantikan draf server yang lama
    add(drafts) {
      const db = ctx.db(), taken = new Set();
      const old = new Map(list.filter(x => x.server).map(x => [x.source, x]));
      // Mutasi asli patungan: catatannya sendiri memakai nominal lain, jadi dikenali lewat tag
      const parts = db.transactions.flatMap(t => (t.tags || []).filter(k => k.startsWith('mutasi:')).map(k => ({ date: t.date, amount: Number(k.slice(7)) }))), usedPart = new Set();
      const fresh = drafts.map(x => {
        if (old.has(x.source)) return old.get(x.source); // pertahankan suntingan yang belum disimpan
        const dup = db.transactions.find(t => !t.demo && !taken.has(t) && t.date === x.date && t.amount === x.amount && (x.type === 'income' ? t.type === 'income' : t.type !== 'income'));
        if (dup) { taken.add(dup); x.on = false; x.why = 'Sepertinya sudah tercatat'; }
        // Teman sudah dicatat bayar lewat "Catat pembayaran", tanggalnya bisa beda beberapa hari dari email bank
        const paid = !dup && x.type === 'income' && db.transactions.find(t => !taken.has(t) && t.type === 'income' && (t.tags || []).includes('teman') && !t.source && t.amount === x.amount && t.account_id === x.account_id && near(t.date, x.date));
        if (paid) { taken.add(paid); x.on = false; x.why = `Sepertinya bayaran ${paid.vendor} yang sudah dicatat. Buang saja.`; }
        const part = !dup && !paid && parts.find(p => !usedPart.has(p) && p.amount === (x.type === 'income' ? x.amount : -x.amount) && near(p.date, x.date));
        if (part) { usedPart.add(part); x.on = false; x.why = 'Bagian dari patungan yang sudah dicatat. Buang saja.'; }
        if (!dup && !paid && !part && x.type === 'income' && Ledger.friendMatches(db.transactions, x).length) x.on = false;
        return x;
      });
      list = list.filter(x => !x.server).concat(fresh); keep(KEY, list); render();
      if (fresh.length) say(`${list.length} draf menunggu dicek.`);
    }
  };
};
