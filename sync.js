// Sinkron dengan Google Sheets lewat Apps Script. Logika inti murni (bisa diuji di Node).
(function (root) {
  const hash = o => JSON.stringify(o);
  const COLS = ['id', 'tanggal', 'jenis', 'akun', 'ke_akun', 'kategori', 'vendor', 'catatan', 'nominal', 'tag', 'tagihan_id', 'bulan_tagihan', 'target_id', 'sumber', 'merchant'];
  const uuid = () => root.crypto.randomUUID();

  // Transaksi aplikasi (pakai id) <-> baris sheet (pakai nama, enak dibaca)
  function toRow(t, db) {
    const name = (list, id) => (list.find(x => x.id === id) || {}).name || '';
    return { id: t.id, tanggal: t.date, jenis: t.type, akun: name(db.accounts, t.account_id), ke_akun: name(db.accounts, t.to_account_id),
      kategori: name(db.categories, t.category_id), vendor: t.vendor || '', catatan: t.note || '', nominal: t.amount, tag: (t.tags || []).join(','),
      tagihan_id: t.bill_id || '', bulan_tagihan: t.bill_month || '', target_id: t.goal_id || '', sumber: t.source || '', merchant: t.merchant || '' };
  }
  function account(db, name) {
    if (!name) return null;
    let a = db.accounts.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!a) db.accounts.push(a = { id: uuid(), name, opening: 0, sort: db.accounts.length });
    return a.id;
  }
  function category(db, name, type) {
    if (type !== 'expense' && type !== 'income') return null;
    const want = name || (type === 'expense' ? 'Others' : 'Additional Income');
    let c = db.categories.find(x => x.kind === type && x.name.toLowerCase() === want.toLowerCase());
    if (!c) db.categories.push(c = { id: uuid(), name: want, kind: type, grp: type === 'income' ? want : 'Others', sort: 999 });
    return c.id;
  }
  function fromRow(r, db) {
    const t = { id: r.id, date: r.tanggal, type: r.jenis, account_id: account(db, r.akun), to_account_id: r.jenis === 'transfer' ? account(db, r.ke_akun) : null,
      category_id: category(db, r.kategori, r.jenis), vendor: r.vendor || '', note: r.catatan || '', amount: Number(r.nominal) };
    if (r.tag) t.tags = String(r.tag).split(',').filter(Boolean);
    if (r.tagihan_id) Object.assign(t, { bill_id: r.tagihan_id, bill_month: r.bulan_tagihan });
    if (r.target_id) t.goal_id = r.target_id;
    if (r.sumber) t.source = r.sumber;
    if (r.merchant) t.merchant = r.merchant;
    return t;
  }
  // Tanggal gajian ikut tersinkron; yang terakhir diubah menang
  const newer = (a, b) => !a ? b : !b || a.t >= b.t ? a : b;
  // Gajian dan cek saldo punya waktu ubah sendiri: mengganti yang satu tidak menimpa yang lain
  const mergeSettings = (a, b) => {
    if (!a || !b) return a || b;
    const { cek: x, ...p } = a, { cek: y, ...q } = b, cek = newer(x, y);
    return { ...((p.t || 0) >= (q.t || 0) ? p : q), ...(cek ? { cek } : {}) };
  };
  const stateOf = db => ({ ...(db.settings ? { settings: db.settings } : {}), accounts: db.accounts, categories: db.categories, bills: db.bills || [], budgets: db.budgets || [], goals: db.goals || [], removed: db.removed || [], ...(db.assets ? { assets: db.assets } : {}), ...(db.logos && Object.keys(db.logos).length ? { logos: db.logos } : {}) });
  // Logo digabung per nama: yang paling baru menang (u kosong = dihapus), supaya logo perangkat lain tidak tertimpa
  function mergeLogos(a, b) {
    const out = {};
    Object.keys(Object.assign({}, a, b)).sort().forEach(k => {
      const x = (a || {})[k], y = (b || {})[k];
      out[k] = !x || (y && y.t > x.t) ? { u: y.u, t: y.t } : { u: x.u, t: x.t };
    });
    return out;
  }
  const canon = row => digest(hash(COLS.map(c => String(row[c] === undefined || row[c] === null ? '' : row[c]))));
  // Sidik pendek (53 bit) supaya catatan sinkron tidak memenuhi penyimpanan HP
  function digest(text) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  // ---------- pengaturan (akun, kategori, tagihan, dst.) digabung per butir
  const LISTS = ['accounts', 'categories', 'bills', 'budgets', 'goals', 'assets'];
  const baseOf = db => {
    const out = { logos: digest(hash(mergeLogos(db.logos))), removed: digest(hash((db.removed || []).slice().sort())), settings: digest(hash(db.settings || null)) };
    LISTS.forEach(k => { out[k] = {}; (db[k] || []).forEach(x => out[k][x.id] = digest(hash(x))); });
    out.names = {}; (db.accounts || []).concat(db.categories || []).forEach(x => out.names[x.id] = x.name);
    return out;
  };
  const same = (a, b) => a.logos === b.logos && a.removed === b.removed && (a.settings || digest('null')) === (b.settings || digest('null')) && LISTS.every(k => {
    const x = a[k] || {}, y = b[k] || {}, ids = Object.keys(x);
    return ids.length === Object.keys(y).length && ids.every(id => x[id] === y[id]);
  });
  // Snapshot versi lama menyimpan teks lengkap; ubah ke sidik pendek
  function upgrade(snap) {
    if (!snap) return null;
    const tx = {};
    Object.keys(snap.tx || {}).forEach(id => { const v = snap.tx[id]; tx[id] = v[0] === '[' ? digest(v) : v; });
    return { tx, base: snap.base || baseOf(JSON.parse(snap.state || '{}')), seen: snap.seen };
  }
  // Nama yang sama dibuat di dua perangkat dianggap satu
  const nameKey = { accounts: x => x.name.toLowerCase(), categories: x => x.kind + ':' + x.name.toLowerCase(), budgets: x => x.scope + ':' + x.name };
  // Tiga arah: yang diubah di perangkat ini menang, selebihnya ikut isi sheet
  function mergeState(base, mine, theirs, needed) {
    const out = {}, moved = {};
    LISTS.forEach(k => {
      const b = base[k] || {}, l = mine[k] || [], r = theirs[k] || [], local = new Map(l.map(x => [x.id, x])), remote = new Set(r.map(x => x.id));
      const edited = x => b[x.id] !== digest(hash(x));
      const list = r.filter(x => local.has(x.id) || !b[x.id]).map(x => local.has(x.id) && edited(local.get(x.id)) ? local.get(x.id) : x);
      // Akun yang dihapus di perangkat lain tetap ada bila catatan baru di sini memakainya; saldo awalnya sudah dipindah
      l.filter(x => !remote.has(x.id) && (edited(x) || needed.has(x.id))).forEach(x => {
        if (k === 'accounts' && b[x.id]) x = Object.assign({}, x, { opening: 0 });
        const twin = nameKey[k] && list.findIndex(y => nameKey[k](y) === nameKey[k](x));
        if (twin === undefined || twin < 0) return void list.push(x);
        moved[x.id] = list[twin].id;
        if (k === 'budgets') list[twin] = Object.assign({}, x, { id: list[twin].id });
      });
      if (list.length || k !== 'assets' || mine.assets || theirs.assets) out[k] = list;
    });
    out.bills = out.bills.map(x => moved[x.account_id] || moved[x.category_id] ? Object.assign({}, x, { account_id: moved[x.account_id] || x.account_id, category_id: moved[x.category_id] || x.category_id }) : x);
    out.goals = out.goals.map(x => moved[x.account_id] ? Object.assign({}, x, { account_id: moved[x.account_id] }) : x);
    out.removed = [...new Set((theirs.removed || []).concat(mine.removed || []))];
    out.logos = mergeLogos(theirs.logos, mine.logos);
    return { state: out, moved };
  }

  const TYPES = ['expense', 'income', 'transfer', 'adjust', 'save'];
  // Baris yang diketik langsung di sheet: tanggal 26/12/2026 diterima
  const isoDate = v => { const m = String(v).trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : String(v).trim(); };
  const usable = r => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(r.tanggal) && TYPES.includes(r.jenis) && !!r.akun && (r.jenis !== 'transfer' || !!r.ke_akun) && Number.isInteger(Number(r.nominal)) && Number(r.nominal) !== 0;

  // db: data aplikasi, snap: keadaan saat sinkron terakhir, call(action, body) -> Promise
  async function run(db, snap, call) {
    snap = upgrade(snap);
    const ask = async (action, body) => { const r = await call(action, body); if (!r.ok) throw new Error(r.error); return r; };
    const real = db.transactions.filter(t => !t.demo), demo = db.transactions.filter(t => t.demo);
    const before = (snap && snap.tx) || {}, here = new Set(real.map(t => t.id));
    // Ganti nama akun bukan perubahan transaksi, jadi bandingkan memakai nama saat sinkron terakhir
    const past = snap ? snap.base.names : {}, asWas = list => list.map(x => past[x.id] ? Object.assign({}, x, { name: past[x.id] }) : x);
    const then = { accounts: asWas(db.accounts), categories: asWas(db.categories) };
    const changed = real.filter(t => before[t.id] !== canon(toRow(t, then)));
    const remove = Object.keys(before).filter(id => !here.has(id));
    // Pengaman: data lokal yang hilang tidak boleh menghapus isi sheet
    if (remove.length > 20 && remove.length > Object.keys(before).length / 2) throw new Error(`${remove.length} transaksi hilang di perangkat ini. Sinkron dihentikan; pakai "Ambil ulang dari Sheets".`);

    // Ambil isi sheet dulu, gabungkan, baru kirim. Perubahan perangkat lain tidak tertimpa.
    const seen = (snap && snap.seen) || {}, got = await ask('pull', { known: { bulan: seen.bulan || {}, state: seen.state || '', logos: seen.logos || '' } });
    const part = !!got.bulan, known = part ? got.ada : !!got.state; // server lama mengirim semuanya
    const theirs = got.state ? JSON.parse(hash(got.state)) : null, theirLogos = part ? got.logos : theirs && (theirs.logos || {});
    if (theirs) theirs.logos = {};
    // Tidak dikirim = sama dengan sinkron terakhir, jadi isi perangkat ini sudah yang terbaru
    const theirBase = known ? Object.assign({}, theirs ? baseOf(theirs) : snap.base, { logos: theirLogos ? digest(hash(mergeLogos(theirLogos))) : snap.base.logos }) : null;
    let state, moved = {};
    if (snap && theirs) ({ state, moved } = mergeState(snap.base, db, theirs, new Set(changed.flatMap(t => [t.account_id, t.to_account_id, t.category_id]))));
    else state = Object.assign({}, theirs || stateOf(db));
    state.logos = mergeLogos(theirLogos, db.logos);
    const settings = mergeSettings(theirs && theirs.settings, db.settings);
    if (settings) state.settings = settings;
    const next = Object.assign({}, db, state);
    LISTS.forEach(k => { if (next[k]) next[k] = next[k].slice(); });
    // Tanpa snapshot, akun dan kategori dicocokkan lewat nama karena id tiap perangkat berbeda
    const names = snap && known ? next : db;
    const point = t => moved[t.account_id] || moved[t.to_account_id] || moved[t.category_id] ? Object.assign({}, t, { account_id: moved[t.account_id] || t.account_id, to_account_id: moved[t.to_account_id] || t.to_account_id, category_id: moved[t.category_id] || t.category_id }) : t;
    const send = changed.map(t => toRow(point(t), names));
    const upsert = send.filter(usable), stuck = send.filter(r => !usable(r)); // satu catatan rusak tidak menghentikan sinkron

    // Bulan yang tidak berubah disusun ulang dari catatan di perangkat ini
    const monthOf = d => /^\d{4}-\d{2}-/.test(d) ? d.slice(0, 7) : 'lain', loose = new Set(seen.lain || []), dirty = new Set(changed.map(t => t.id));
    const still = m => part && m !== 'lain' && !!(seen.bulan || {})[m] && seen.bulan[m] === got.bulan[m];
    const rows = new Map();
    if (part) real.forEach(t => { if (!dirty.has(t.id) && !loose.has(t.id) && still(monthOf(t.date))) rows.set(t.id, toRow(t, then)); });
    got.transaksi.forEach(r => rows.set(r.id, r));
    remove.forEach(id => rows.delete(id));
    upsert.concat(stuck).forEach(r => rows.set(r.id, r));
    // Baris lama masih memakai nama sebelum diganti: ikuti nama barunya, jangan membuat akun baru
    const latest = (list, name, kind) => {
      const x = snap && known && name && ((theirs || then)[list] || []).find(y => y.name.toLowerCase() === name.toLowerCase() && (!kind || y.kind === kind));
      return ((x && next[list].find(y => y.id === x.id)) || { name }).name;
    };
    const lewat = {}; Object.keys(seen.lewat || {}).forEach(m => { if (still(m)) lewat[m] = seen.lewat[m]; });
    const bad = new Set(stuck.map(r => r.id)), mine = new Set(upsert.map(r => r.id)), tx = [];
    rows.forEach(r => {
      if (bad.has(r.id)) return;
      const m = monthOf(r.tanggal);
      r = Object.assign({}, r, { tanggal: isoDate(r.tanggal) });
      if (!usable(r)) return void (lewat[m] = (lewat[m] || 0) + 1);
      if (!mine.has(r.id)) {
        const now = { akun: latest('accounts', r.akun), ke_akun: latest('accounts', r.ke_akun), kategori: latest('categories', r.kategori, r.jenis) };
        if (Object.keys(now).some(k => String(now[k] || '').toLowerCase() !== String(r[k] || '').toLowerCase())) { Object.assign(r, now); upsert.push(r); }
      }
      tx.push(fromRow(r, next));
    });
    const kept = real.filter(t => bad.has(t.id)).map(point);
    next.transactions = tx.concat(kept, demo.map(t => Object.assign(fromRow(toRow(t, names), next), { demo: true })));

    const base = baseOf(next), stateNew = !known || !same(base, theirBase), logosNew = !known || base.logos !== theirBase.logos;
    if (upsert.length || remove.length || stateNew) {
      const body = stateNew ? stateOf(next) : undefined, light = part && stateNew && !logosNew;
      if (light) delete body.logos;
      await ask('push', Object.assign({ upsert, remove, state: body }, light ? { keepLogos: true } : {}));
    }
    // Bulan yang baru saja kita ubah diambil lagi di sinkron berikutnya
    let now;
    if (part) {
      const bulan = Object.assign({}, got.bulan); delete bulan.lain; upsert.forEach(r => delete bulan[monthOf(r.tanggal)]);
      now = { bulan, lain: got.transaksi.filter(r => monthOf(r.tanggal) === 'lain').map(r => r.id), lewat, state: stateNew ? '' : got.sidik.state, logos: logosNew ? '' : got.sidik.logos };
    }
    const skipped = Object.values(lewat).reduce((a, n) => a + n, 0);
    const done = {}, used = new Set(upsert.flatMap(r => String(r.sumber || '').split(' ')).filter(Boolean));
    tx.forEach(t => done[t.id] = canon(toRow(t, next)));
    return { db: next, snap: Object.assign({ tx: done, base }, now ? { seen: now } : {}), drafts: got.draf.filter(d => !String(d.sumber).split(' ').some(x => used.has(x))), sent: mine.size, removed: remove.length, skipped: skipped + stuck.length };
  }
  // Draf server menjadi draf layar yang sama dengan hasil screenshot
  function toDraft(r, db) {
    return { server: true, source: r.sumber, merchant: r.merchant, raw: '', date: r.tanggal, type: r.jenis, amount: Number(r.nominal), vendor: r.vendor,
      note: [r.jam, r.catatan].filter(Boolean).join(' · '), account_id: account(db, r.akun), to_account_id: r.jenis === 'transfer' ? account(db, r.ke_akun) : null,
      category_id: category(db, r.kategori, r.jenis), on: true, hints: [], why: r.alasan && !/^(BNI|BNI \+ BTN)$/.test(r.alasan) ? r.alasan : '' };
  }
  const snapshotOf = (db, old) => {
    const tx = {};
    db.transactions.filter(t => !t.demo).forEach(t => tx[t.id] = canon(toRow(t, db)));
    return Object.assign({ tx, base: baseOf(db) }, old && old.seen ? { seen: old.seen } : {});
  };
  // Jadikan sheet tujuan sama persis dengan data sumber (dipakai versi DEV untuk membuang data uji)
  async function mirror(source, call) {
    const ask = async (action, body) => { const r = await call(action, body); if (!r.ok) throw new Error(r.error); return r; };
    const real = source.transactions.filter(t => !t.demo);
    if (!real.length) throw new Error('Data sumber kosong, tidak ada yang disalin.');
    const got = await ask('pull', {}), there = new Map(got.transaksi.map(r => [r.id, canon(r)]));
    const rows = real.map(t => toRow(t, source)).filter(usable), ids = new Set(rows.map(r => r.id));
    const upsert = rows.filter(r => there.get(r.id) !== canon(r)), remove = [...there.keys()].filter(id => !ids.has(id));
    const state = stateOf(source); delete state.logos;
    await ask('push', { upsert, remove, state, keepLogos: true });
    return { changed: upsert.length, removed: remove.length };
  }
  const api = { mirror, run, mergeLogos, toRow, fromRow, toDraft, snapshotOf };
  if (typeof module !== 'undefined') module.exports = api; else root.Sync = api;
})(typeof window !== 'undefined' ? window : globalThis);
