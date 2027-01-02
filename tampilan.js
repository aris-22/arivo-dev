// Tampilan 1.17.0. Dimuat oleh app.js, kecuali pengguna memilih tampilan lama di Settings.
// Home. Rumus tetap dari ledger.js; berkas ini hanya menyusun tampilannya.
window.Gaya = (() => {
  const A = window.ARIVO, L = Ledger, $ = id => document.getElementById(id), root = document.documentElement;

  const el = (t, c, ...n) => { const e = document.createElement(t); if (c) e.className = c; e.append(...n.filter(x => x !== null && x !== undefined && x !== false)); if (t === 'button') e.type = 'button'; return e; };
  const btn = (c, run, ...n) => { const b = el('button', c, ...n); b.onclick = run; return b; };
  const sum = l => l.reduce((x, t) => x + t.amount, 0), fmt = (d, o) => new Date(d + 'T00:00').toLocaleDateString('id-ID', o), dm = d => fmt(d, { day: 'numeric', month: 'short' });
  const rp = A.rp, num = n => window.PRIVATE ? '•••' : (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('id-ID');
  const short = n => window.PRIVATE ? '•••' : Math.abs(n) >= 1e6 ? (n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt' : Math.round(n / 1e3) + ' rb';
  const svg = (w, h, inner, cls) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); s.innerHTML = inner; return s; };
  let now = 'kartu', F = null, moods = {}, known = null;

  // ---------- fakta periode, semuanya dari ledger.js
  function facts() {
    const db = A.db(), t = A.today(), cut = A.cut(), per = L.periodOf(t, cut), { start, end } = L.periodRange(per, cut), all = L.summaryTxs(db), inP = x => x.date >= start && x.date <= end;
    const ex = all.filter(x => x.type === 'expense' && inP(x)), safe = L.safeDaily(db, sum(ex), t, start, end), bal = L.balances(db.accounts, db.transactions);
    return { db, t, cut, per, start, end, all, ex, safe, bal, inc: all.filter(x => x.type === 'income' && inP(x)), left: L.daysBetween(t, end) + 1, due: L.unpaidBills(db, end).sort((a, b) => a.date.localeCompare(b.date)),
      cat: id => db.categories.find(c => c.id === id) || {}, acc: id => db.accounts.find(a => a.id === id) || {}, spent: (from, to) => sum(all.filter(x => x.type === 'expense' && x.date >= from && x.date <= to)),
      office: sum(L.officePending(db.transactions)), friend: sum(L.friendPending(db.transactions)), invest: (db.assets || []).reduce((x, a) => x + Math.round(a.qty * (a.type === 'stock' ? 100 : 1) * a.price), 0), accs: db.accounts.filter(a => bal[a.id]).sort((a, b) => bal[b.id] - bal[a.id]) };
  }
  // ---------- pintu ke fitur asli
  const set = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('change', { bubbles: true })); };
  const add = (kind, o = {}) => { A.add(kind || 'expense'); if (o.acc) set('account', o.acc); if (o.to) set('to', o.to); if (o.cat) set('category', o.cat); };
  const icon = (c, big) => { const i = el('span', 'gi'); i.append(Charts.icon(c.name, c.grp)); return i; };
  const logo = a => { const i = el('span', 'gi'); i.append(Brand.badge(a.name, true)); return i; };
  const head = (t, label, run) => el('div', 'gh', el('h2', '', t), label && btn('gl', run, label));
  const dueRow = u => { const n = L.daysBetween(F.t, u.date); return el('div', 'gdue', el('div', '', el('b', '', u.bill.name), el('small', n <= 3 ? 'soon' : '', `${dm(u.date)}, ${n < 0 ? `lewat ${-n} hari` : n ? `${n} hari lagi` : 'hari ini'}`)), el('span', 'num', num(u.bill.amount)), btn('gpay', () => A.pay(u.bill, u), 'Bayar')); };
  const dues = (title = 'Upcoming Bills') => F.due.length ? el('section', 'gs', head(title, 'Semua', () => A.show('bills')), ...F.due.slice(0, 3).map(dueRow)) : null;
  const row = t => A.row(t, { date: false });
  const lately = n => F.db.transactions.filter(t => t.type !== 'adjust' && t.date <= F.t).reverse().sort((a, b) => b.date.localeCompare(a.date)).slice(0, n);
  const bar = (v, c) => { const i = el('i'); i.style.width = Math.max(0, Math.min(1, v)) * 100 + '%'; return el('div', 'gbar ' + (c || ''), i); };
  // Uang yang masih ditunggu dan investasi: satu tempat di tiap gaya
  const waits = () => [F.office && ['Talangan kantor', F.office, () => $('claimBtn').click()], F.friend && ['Patungan teman', F.friend, () => $('oweBtn').click()], F.invest && ['Investasi', F.invest, () => A.show('assets')]].filter(Boolean);
  const MOOD = { senang: ['Senang', 'M21 38q11 11 22 0'], biasa: ['Biasa', 'M22 41h20'], lelah: ['Lelah', 'M23 43q4-5 9 0t9 0'], sesal: ['Menyesal', 'M21 45q11-11 22 0'] };
  const face = (m, c = '') => svg(64, 64, m ? `<circle cx="32" cy="32" r="30" class="f-${m}"/><path d="${m === 'lelah' ? 'M18 26h9M37 26h9' : 'M23 24v4M41 24v4'}M0 0" class="fl"/><path d="${MOOD[m][1]}" class="fl"/>` : '<circle cx="32" cy="32" r="29" class="f-none"/>', 'face ' + c);
  const faces = (t, run) => el('div', 'faces', ...Object.keys(MOOD).map(m => { const b = btn(moods[t.id] === m ? 'on' : '', () => { if (moods[t.id] === m) delete moods[t.id]; else moods[t.id] = m; keep(); run && run(); draw(); if (window.Halaman) Halaman.fill(); }, face(m), el('small', '', MOOD[m][0])); b.setAttribute('aria-pressed', moods[t.id] === m); return b; }));
  const keep = () => { try { localStorage.setItem('arivo-rasa', JSON.stringify(moods)); } catch (e) {} };
  const top = l => { const n = {}; l.forEach(t => { const m = moods[t.id]; if (m) n[m] = (n[m] || 0) + 1; }); return Object.keys(n).sort((a, b) => n[b] - n[a])[0]; };
  function kartu() {
    const g = F.db.goals.map(x => ({ x, s: L.goalSaved(x, F.db.accounts, F.db.transactions) }));
    const act = (c, name, t, run) => btn(c, run, Icons.make(name), t), cap = F.safe.budget ? F.safe.budget.amount : 0;
    return [el('section', 'gs kcard', el('small', '', 'Total saldo'), el('b', 'num kbig', rp(F.safe.total)), el('div', 'kacts', act('k1', 'expense', 'Catat', () => add()), act('', 'transfer', 'Transfer', () => add('transfer')), act('', 'bills', 'Bayar', () => F.due.length ? A.pay(F.due[0].bill, F.due[0]) : A.show('bills')))),
      el('section', 'gs kpair', btn('ktile', () => A.show('budget'), el('small', '', 'Aman per hari'), el('b', 'num', rp(F.safe.perDay)), cap ? bar(F.safe.spent / cap) : null, el('small', '', `${F.left} hari sampai gajian`)), btn('ktile', () => A.show('report'), el('small', '', 'Keluar periode ini'), el('b', 'num', rp(sum(F.ex))), bar(sum(F.ex) / Math.max(1, sum(F.inc))), el('small', '', `dari masuk ${short(sum(F.inc))}`))),
      g.length ? el('section', 'gs', head('Your Next Goal', 'Semua', () => A.show('budget')), ...g.slice(0, 2).map(({ x, s }) => btn('kgoal', () => A.show('budget'), el('b', '', x.name), el('span', 'num', `${rp(s)} dari ${rp(x.target)}`), bar(s / x.target), el('span', 'num kp', Math.round(s / x.target * 100) + '%')))) : null,
      el('section', 'gs', head('Accounts', 'Semua', () => A.show('assets')), el('div', 'kaccs', ...Muka.urut(F.accs).map(a => { const f = Muka.of(a.id, a.name), b = btn('kacc mk', () => A.openHistory({ account: a.id, range: 'all' }), Muka.isi(f, true), logo(a), el('span', '', a.name), el('b', 'num', num(F.bal[a.id]))); Muka.pasang(b, f); return b; }))),
      dues(), el('section', 'gs', head('Recent Activity', 'Semua', () => A.show('history')), ...lately(6).map(t => { const r = row(t), s = r.querySelector('.who .mute'); if (s) s.textContent = `${t.date === F.t ? 'Hari ini' : dm(t.date)} · ${s.textContent}`; return r; })),
      waits().length ? el('section', 'gs', head('Pending & Assets'), ...waits().map(([a, v, run]) => btn('gline', run, el('span', '', a), el('span', 'num', rp(v))))) : null];
  }

  // ---------- kerangka

  function draw() {
    let box = $('gaya'); if (!box) { box = el('div'); box.id = 'gaya'; $('home').prepend($('offline'), box); }
    F = facts(); box.replaceChildren(...kartu().filter(Boolean));
    const ids = new Set(F.db.transactions.map(t => t.id)); // belanja baru: tanyakan rasanya sekali, boleh dilewati
    if (known) { const t = F.db.transactions.find(x => !known.has(x.id) && x.type === 'expense' && !L.isClaim(x)); if (t && ids.size === known.size + 1) { if (window.formMood) { moods[t.id] = window.formMood; window.formMood = null; keep(); setTimeout(draw); } } } known = ids;
  }

  function use() {
    root.dataset.gaya = now;
     draw(); if (window.Halaman) Halaman.restyle(); scrollTo(0, 0);
  }
  try { moods = JSON.parse(localStorage.getItem('arivo-rasa')) || {}; } catch (e) {}
  use();
  return { draw, use, kit: { A, L, $, el, btn, sum, fmt, dm, rp, num, short, svg, add, set, icon, logo, head, row, bar, face, faces, top, MOOD, facts, keep, get moods() { return moods; } } };
})();

// Gabungan pilihan pemilik: dasar Kartu, History dan form dari Rasa, Assets dan Bills berupa tumpukan, Reports dengan lima pertanyaan.
window.Tambah = (P, T) => {
  const { K, A, L, $, el, btn, sum, dm, rp, num, short, add, logo, head, bar, face, MOOD, dyn, put, days, link, click, ofAcc, sec, wealth, dues, rep, pile, tile, dark, kb, bars, pct, gainTxt, open, fill, ask, invTools, chSay } = T, M = window.Muka;
  // Logo kartu = logo yang sudah dipasang pengguna di Settings > Logo bank & merchant (Brand).
  const logoT = n => { const l = Brand.all()[String(n).trim().toLowerCase()]; return l && l.u ? l.t : 0; };
  // ========== Assets: dompet. Rapat: geser kartu depan ke samping untuk membaliknya ke belakang. Tarik ke bawah: semua kartu terbuka, ketuk untuk memilih.
  const SL = 16, PK = 54, mix = (a, b, t) => a + (b - a) * t;
  function kartu(x) {
    const c = btn('kt', null), lg = x.acc && logo(x.acc); M.pasang(c, x.f); c.dataset.id = x.id;
    c.append(M.isi(x.f), el('span', 'k1r', lg && lg.querySelector('img') ? lg : null, el('b', '', x.name), el('b', 'num kv', x.val)), el('span', 'k2r', el('span', '', x.jenis), x.sub ? el('span', '', x.sub) : null)); return c;
  }
  function deck(onFront, onOpen) {
    const box = el('div', 'deck'); let list = [], sig = '', lebar = 0, g = null, tap = true; // lebar: 0 = rapat, 1 = terbuka
    const tinggi = () => box.clientWidth * 214 / 340 || 240, sisip = () => Math.min(list.length - 1, 2) * SL, rapat = i => ({ y: sisip() - Math.min(i, 2) * SL, s: 1 - Math.min(i, 2) * .05 }), buka = i => ({ y: (list.length - 1 - i) * PK, s: 1 });
    const pos = (i, t) => { const a = rapat(i), b = buka(i); return { y: mix(a.y, b.y, t), s: mix(a.s, b.s, t) }; }, tf = (x, y, s, r) => `translate3d(${x}px,${y}px,0) scale(${s}) rotate(${r || 0}deg)`;
    function place(t = lebar) { const H = tinggi(), n = list.length; box.classList.toggle('lebar', t > .2); box.style.height = H + mix(sisip(), (n - 1) * PK, t) + 'px'; list.forEach((x, i) => { const p = pos(i, t), c = x.n; c.style.zIndex = n - i; c.style.transform = tf(0, p.y, p.s); c.style.visibility = i > 3 && !t ? 'hidden' : ''; c.classList.toggle('front', !i); c.tabIndex = i && !t ? -1 : 0; c.setAttribute('aria-hidden', i && !t ? 'true' : 'false'); c.setAttribute('aria-label', i ? `${x.name}, ${x.val}. Pilih kartu ini` : `${x.name}, ${x.val}`); }); }
    const live = on => box.classList.toggle('live', on), keep = () => { const ids = list.map(x => x.id); M.st.urut = [...ids, ...M.st.urut.filter(i => !ids.includes(i))]; M.save(); };
    const set = v => { lebar = v; live(false); place(); onOpen && onOpen(!!v); }, pilih = x => { list = [x, ...list.filter(y => y !== x)]; keep(); set(0); onFront(x); };
    const W = () => box.clientWidth;
    function balik(dir) { // kiri: kartu depan keluar lalu masuk ke paling belakang; kanan: kartu paling belakang kembali ke depan
      if (list.length < 2 || box.dataset.sibuk) return; box.dataset.sibuk = '1'; live(false);
      if (dir < 0) { const x = list[0]; x.n.style.transform = tf(-W() * 1.04, sisip() - 6, .98, -7); list.slice(1).forEach((y, i) => { const p = rapat(i); y.n.style.visibility = i > 2 ? 'hidden' : ''; y.n.style.transform = tf(0, p.y, p.s); }); setTimeout(() => { list.push(list.shift()); x.n.style.zIndex = 0; keep(); place(); onFront(list[0]); delete box.dataset.sibuk; }, 210); }
      else { const x = list[list.length - 1]; live(true); x.n.style.visibility = ''; x.n.style.transform = g && g.in ? g.in : tf(-W() * 1.04, sisip() - 6, .98, -7); x.n.style.zIndex = list.length + 2; void x.n.offsetWidth; live(false); list.unshift(list.pop()); keep(); place(); onFront(x); setTimeout(() => { delete box.dataset.sibuk; }, 260); }
    }
    const mulai = (x, y, t) => { g = { x, y, t, m: '' }; tap = true; };
    function gerak(x, y, t) { // true = gerakan ini milik tumpukan, halaman jangan ikut bergulir
      if (!g) return false; const dx = x - g.x, dy = y - g.y; g.v = (x - (g.lx || g.x)) / Math.max(1, t - (g.lt || g.t)); g.lx = x; g.lt = t;
      if (!g.m) { if (Math.hypot(dx, dy) < 7) return false; g.m = Math.abs(dx) > Math.abs(dy) ? lebar || list.length < 2 ? 'x' : 'geser' : list.length > 1 && (lebar ? dy < 0 && scrollY < 3 : dy > 0 && scrollY < 3) ? 'buka' : 'x'; tap = false; if (g.m === 'x') { g = null; return false; } live(true); }
      if (g.m === 'buka') { const jauh = Math.max(120, (list.length - 1) * PK * .8); g.t1 = Math.max(0, Math.min(1, lebar + dy / jauh)); list.forEach(c => { c.n.style.visibility = ''; }); place(Math.max(.001, g.t1)); return true; }
      const f = Math.min(1, Math.abs(dx) / (W() * .62)); g.dx = dx;
      if (dx <= 0) { list[list.length - 1].n.style.zIndex = 1; list[0].n.style.transform = tf(dx, sisip() - f * 5, 1, dx / 42); list.slice(1, 4).forEach((c, i) => { const a = rapat(i + 1), b = rapat(i); c.n.style.visibility = ''; c.n.style.transform = tf(0, mix(a.y, b.y, f), mix(a.s, b.s, f)); }); }
      else { const l = list[list.length - 1].n, o = -W() * 1.04 + dx * 1.3; l.style.visibility = ''; l.style.zIndex = list.length + 2; g.in = tf(Math.min(0, o), sisip() - 4, .99, Math.min(0, o) / 46); l.style.transform = g.in; list.slice(0, 3).forEach((c, i) => { if (c.n === l) return; const a = rapat(i), b = rapat(i + 1); c.n.style.transform = tf(0, mix(a.y, b.y, f), mix(a.s, b.s, f)); }); }
      return true;
    }
    function lepas() { if (!g) return; const s = g; if (s.m === 'buka') set(s.t1 > (lebar ? .75 : .25) ? 1 : 0); else if (s.m === 'geser') { if (Math.abs(s.dx) > W() * .26 || (Math.abs(s.v) > .45 && Math.abs(s.dx) > 24 && Math.sign(s.v) === Math.sign(s.dx))) balik(Math.sign(s.dx)); else { live(false); place(); } } g = null; setTimeout(() => { tap = true; }, 60); }
    box.addEventListener('touchstart', e => { if (e.touches.length === 1 && !box.dataset.sibuk) mulai(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp); }, { passive: true });
    box.addEventListener('touchmove', e => { if (gerak(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) && e.cancelable) e.preventDefault(); }, { passive: false }); box.addEventListener('touchend', lepas); box.addEventListener('touchcancel', lepas);
    box.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button || box.dataset.sibuk) return; mulai(e.clientX, e.clientY, e.timeStamp); const mv = m => gerak(m.clientX, m.clientY, m.timeStamp), up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); lepas(); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); });
    box.addEventListener('dragstart', e => e.preventDefault()); box.addEventListener('keydown', e => { if (lebar) { if (e.key === 'Escape') set(0); return; } if (e.key === 'ArrowLeft') { e.preventDefault(); balik(-1); } if (e.key === 'ArrowRight') { e.preventDefault(); balik(1); } });
    new ResizeObserver(() => { if (!g && box.clientWidth) { live(true); place(); requestAnimationFrame(() => live(false)); } }).observe(box);
    return { box, open: () => !!lebar, toggle: () => set(lebar ? 0 : 1), front: () => list[0], set(items) { const k = JSON.stringify(items.map(i => [i.id, i.name, i.val, i.sub, i.f, i.acc ? logoT(i.name) : 0])); if (k !== sig) { sig = k; list = items.map(i => ({ ...i, n: kartu(i) })); list.forEach(x => { x.n.onclick = () => { if (!tap) return; if (lebar && list.length > 1) pilih(x); else if (x.tap) x.tap(); }; }); box.replaceChildren(...list.slice().reverse().map(x => x.n)); } live(true); place(); requestAnimationFrame(() => live(false)); if (list[0]) onFront(list[0]); } };
  }
  const lembar = (judul, ...n) => { const box = el('div', 'gsheet'), shut = () => box.remove(); box.append(el('div', 'gpanel', head(judul, 'Selesai', shut), ...n)); box.onclick = e => { if (e.target === box) shut(); }; document.body.append(box); return shut; };
  function desain(acc) {
    const prev = el('div', 'prev'), w = el('div', 'sw'), m = el('div', 'lib'), f = el('input'); let pt, ur, nb, logoUI, kerja = null; const msg = el('p', 'ghint', 'Foto hanya disimpan di perangkat ini. Tutup nomor kartu dan nama sebelum memotret.'); f.type = 'file'; f.accept = 'image/*'; f.hidden = true; f.id = 'kartuFoto';
    const now = () => M.of(acc.id, acc.name), set = o => { M.st.muka[acc.id] = { ...(M.st.muka[acc.id] || {}), ...o }; M.save(); draw(); fill('assets'); Gaya.draw(); };
    function draw() { const v = now(), c = kartu({ id: acc.id, name: acc.name, jenis: v.jenis, val: rp(wealth().bal[acc.id]), sub: '', f: v, acc }); c.classList.add('front'); c.disabled = true; prev.replaceChildren(c); pt.hidden = nb.hidden = !v.foto; { if (logoUI) logoUI(Brand.has(acc.name)); } ur.hidden = !v.foto || !((kerja || {}).hapus || []).length;
      w.replaceChildren(...Object.entries(M.WARNA).map(([k, h]) => { const on = v.w === k && !v.foto, b = btn(on ? 'on' : '', () => set({ w: k, foto: null })); b.style.background = `linear-gradient(135deg,${h[0]} 50%,${h[1]} 50%)`; b.setAttribute('aria-label', 'Warna ' + k); b.setAttribute('aria-pressed', on); return b; }));
      const at = m.scrollLeft; m.replaceChildren(...[...M.FISIK, ...Object.keys(M.ART).filter(k => !M.FISIK.includes(k))].map(k => { const on = v.m === k && !v.foto, b = btn(on ? 'on' : '', () => set({ m: k, foto: null }), M.isi({ m: k, w: v.w }, true), el('small', '', M.NAMA[k])); b.setAttribute('aria-pressed', on); return b; })); m.scrollLeft = at; }
    // Foto dirapikan sendiri: tepi kosong dibuang, kartu tegak direbahkan, lalu dipotong ke ukuran kartu.
    function rapikan(i) {
      const k = Math.min(1, 1400 / Math.max(i.width, i.height)), W = Math.round(i.width * k), H = Math.round(i.height * k), a = document.createElement('canvas'); a.width = W; a.height = H; const x = a.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0, W, H);
      const d = x.getImageData(0, 0, W, H).data, c0 = [0, 1, 2, 3].map(n => d[n]), sama = p => c0[3] < 128 ? d[p + 3] < 128 : Math.abs(d[p] - c0[0]) + Math.abs(d[p + 1] - c0[1]) + Math.abs(d[p + 2] - c0[2]) < 24; let l = W, r = -1, t = H, b = -1;
      for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) if (!sama((y * W + q) * 4)) { if (q < l) l = q; if (q > r) r = q; if (y < t) t = y; if (y > b) b = y; }
      if (r - l < W * .3 || b - t < H * .3) { l = 0; t = 0; r = W - 1; b = H - 1; } const w = r - l + 1, h = b - t + 1, tegak = h > w * 1.15, w2 = tegak ? h : w, h2 = tegak ? w : h, s = Math.max(680 / w2, 428 / h2) * 1.02;
      const c = document.createElement('canvas'), g = c.getContext('2d'), m = x.getImageData(Math.round(l + w / 2), t + Math.round(h * .03), 1, 1).data; c.width = 680; c.height = 428; g.fillStyle = `rgb(${m[0]},${m[1]},${m[2]})`; g.fillRect(0, 0, 680, 428); g.translate(340, 214); if (tegak) g.rotate(-Math.PI / 2); g.scale(s, s); g.drawImage(a, l, t, w, h, -w / 2, -h / 2, w, h); return { asli: c.toDataURL('image/jpeg', .86), hapus: tegak ? [NAMA] : [] };
    }
    // Hapus tulisan di foto: hanya piksel tulisannya yang diganti, diisi dari warna di sekelilingnya supaya motif kartu tetap ada.
    function bersih(g, a, cek) {
      const x = Math.max(0, Math.round(a.x * 680)), y = Math.max(0, Math.round(a.y * 428)), w = Math.min(680 - x, Math.round(a.w * 680)), h = Math.min(428 - y, Math.round(a.h * 428)); if (w < 8 || h < 8) return false;
      const im = g.getImageData(x, y, w, h), d = im.data, n = w * h, lum = new Float32Array(n); for (let p = 0; p < n; p++) lum[p] = d[p * 4] * .3 + d[p * 4 + 1] * .59 + d[p * 4 + 2] * .11;
      const mid = [...lum].sort((q, r) => q - r)[n >> 1], inti = new Uint8Array(n), m = new Uint8Array(n); let jml = 0; for (let p = 0; p < n; p++) if (Math.abs(lum[p] - mid) > 26) { inti[p] = 1; jml++; }
      if (!jml || jml > n * .42 || (cek && jml < n * .02)) return false;
      for (let b = 0; b < h; b++) for (let k = 0; k < w; k++) if (inti[b * w + k]) for (let e = -3; e <= 3; e++) for (let q = -3; q <= 3; q++) { const B = b + e, K2 = k + q; if (B >= 0 && K2 >= 0 && B < h && K2 < w) m[B * w + K2] = 1; }
      let sisa = true; while (sisa) { sisa = false; const isi = []; for (let b = 0; b < h; b++) for (let k = 0; k < w; k++) { const p = b * w + k; if (!m[p]) continue; let c = 0, r = [0, 0, 0]; for (let e = -2; e <= 2; e++) for (let q = -2; q <= 2; q++) { const B = b + e, K2 = k + q; if (B < 0 || K2 < 0 || B >= h || K2 >= w) continue; const o = B * w + K2; if (!m[o]) { c++; r[0] += d[o * 4]; r[1] += d[o * 4 + 1]; r[2] += d[o * 4 + 2]; } } if (c > 2) isi.push([p, r.map(z => z / c)]); } isi.forEach(([p, r]) => { d[p * 4] = r[0]; d[p * 4 + 1] = r[1]; d[p * 4 + 2] = r[2]; m[p] = 0; sisa = true; }); }
      g.putImageData(im, x, y); return true;
    }
    const NAMA = { x: .425, y: .615, w: .155, h: .345 }; // letak nama pada kartu tegak yang direbahkan
    async function cetak(o, baru) {
      const v = { asli: (M.st.muka[acc.id] || {}).foto, hapus: [], ...kerja, ...o }; if (!v.asli) return; const i = new Image(); i.src = v.asli; await i.decode();
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = 680; c.height = 428; g.drawImage(i, 0, 0); v.hapus = v.hapus.filter(a => bersih(g, a, baru)); const lama = M.st.muka[acc.id]; M.st.muka[acc.id] = { ...lama, foto: c.toDataURL('image/jpeg', .82) }; if (!M.save()) { if (lama) M.st.muka[acc.id] = lama; else delete M.st.muka[acc.id]; M.save(); msg.textContent = 'Penyimpanan perangkat hampir penuh, foto tidak dipasang.'; return; } kerja = v; set({});
    }
    async function putar() { const v = { asli: M.st.muka[acc.id].foto, ...kerja }, i = new Image(); i.src = v.asli; await i.decode(); const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 680; c.height = 428; g.translate(680, 428); g.rotate(Math.PI); g.drawImage(i, 0, 0); await cetak({ asli: c.toDataURL('image/jpeg', .92), hapus: (v.hapus || []).map(a => ({ ...a, x: 1 - a.x - a.w, y: 1 - a.y - a.h })) }); }
    f.onchange = async () => { const file = f.files[0]; if (!file) return; try { kerja = null; await cetak(rapikan(await createImageBitmap(file)), true); } catch (e) { msg.textContent = 'Gambar ini tidak bisa dipakai.'; } f.value = ''; };
    pt = btn('gbig', putar, 'Putar foto 180°'); nb = el('div', 'nmb', el('p', 'ghint', 'Ketuk tulisan di foto untuk menghapusnya.'), ur = btn('', () => cetak({ hapus: kerja.hapus.slice(0, -1) }), 'Urungkan'));
    prev.onclick = e => { const v = M.st.muka[acc.id] || {}; if (!v.foto) return; const q = prev.getBoundingClientRect(), W2 = .17, H2 = .2; cetak({ hapus: [...((kerja || {}).hapus || []), { x: Math.max(0, (e.clientX - q.left) / q.width - W2 / 2), y: Math.max(0, (e.clientY - q.top) / q.height - H2 / 2), w: W2, h: H2 }] }); };
    const lf = el('input'), lb = btn('gbig', () => lf.click()), lh = btn('gbig', () => { Brand.set(acc.name, null); segar(); }, 'Hapus logo'), lw = el('div', 'two', lb, lh), segar = () => { draw(); fill('assets'); Gaya.draw(); }; lf.type = 'file'; lf.accept = 'image/*'; lf.hidden = true; lf.id = 'kartuLogo';
    lf.onchange = async () => { const file = lf.files[0]; if (!file) return; try { Brand.set(acc.name, await Brand.shrink(file)); msg.textContent = `Logo ${acc.name} terpasang, dipakai juga di daftar dan form.`; segar(); } catch (e) { msg.textContent = 'Gambar ini tidak bisa dipakai.'; } lf.value = ''; };
    logoUI = ada => { lb.textContent = ada ? 'Ganti logo' : 'Pasang logo'; lh.hidden = !ada; lw.classList.toggle('satu', !ada); };
    lembar('Card Design', prev, nb, m, w, el('div', 'two', btn('gbig', () => f.click(), 'Pakai foto kartu'), btn('gbig', () => { delete M.st.muka[acc.id]; M.save(); draw(); fill('assets'); Gaya.draw(); }, 'Desain bawaan')), pt, lw, f, lf, msg); draw(); const o = m.querySelector('.on'); if (o) m.scrollLeft = o.offsetLeft - m.clientWidth / 2 + o.offsetWidth / 2;
  }
  function urutkan(list) {
    const ul = el('div', 'ur'), ids = () => [...ul.children].map(r => r.dataset.id), done = () => { const a = ids(); M.st.urut = [...a, ...M.st.urut.filter(i => !a.includes(i))]; M.save(); fill('assets'); Gaya.draw(); };
    list.forEach(a => { const d = el('i', 'dot2'), h = btn('hdl', null, '≡'), r = el('div', 'urr', d, el('b', '', a.name), h); r.dataset.id = a.id; d.style.background = M.WARNA[M.of(a.id, a.name).w][1]; h.setAttribute('aria-label', `Pindahkan ${a.name}. Pakai panah atas dan bawah`);
      h.onpointerdown = e => { e.preventDefault(); r.classList.add('ang'); // didengar di window: baris yang pindah tempat kehilangan tangkapan jari
        const mv = m => { const o = [...ul.children].filter(x => x !== r), at = o.find(x => { const q = x.getBoundingClientRect(); return m.clientY < q.top + q.height / 2; }) || null; if (r.nextSibling !== at) ul.insertBefore(r, at); }, up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); r.classList.remove('ang'); done(); };
        addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); };
      h.onkeydown = e => { const t = e.key === 'ArrowUp' ? r.previousSibling : e.key === 'ArrowDown' ? r.nextSibling : null; if (!t) return; e.preventDefault(); e.key === 'ArrowUp' ? t.before(r) : t.after(r); h.focus(); done(); }; ul.append(r); });
    lembar('Card Order', el('p', 'ghint', 'Tarik tanda ≡. Yang paling atas tampil paling depan.'), ul);
  }
  P.assets = S => {
    const t = dyn(), det = dyn(), nol = dyn(), inv = dyn(), cap = el('p', 'ghint ctr'), say = o => { cap.textContent = o ? 'Ketuk kartu untuk memilihnya' : 'Geser ke samping untuk melihat kartu lain, tarik ke bawah untuk membuka semuanya'; top(o); }; let w, on = [];
    const d1 = deck(x => { const a = x.acc, f = w.flow[a.id], g = w.goal(a.id); put(det, el('section', 'gs kdet', el('div', 'gh', el('span', '', el('small', '', a.name), el('b', 'num kd', rp(w.bal[a.id]))), link('Ubah desain', () => desain(a))), el('p', 'kf', el('span', '', `Masuk ${rp(f.in)}`), el('span', '', `Keluar ${rp(f.out)}`)), g && g.target ? el('p', 'kf', `${g.name}: ${pct(w.bal[a.id], g.target)}% dari ${rp(g.target)}`) : null, el('div', 'kacts lite', kb('k1', 'Catat', () => add('expense', { acc: a.id })), kb('', 'Transfer', () => add('transfer', { acc: a.id })), kb('', 'Riwayat', ofAcc(a.id))), ...A.db().transactions.filter(y => (y.account_id === a.id || y.to_account_id === a.id) && y.date <= A.today()).sort((p, q) => q.date.localeCompare(p.date)).slice(0, 4).map(y => A.row(y)))); }, say), d2 = deck(() => {});
    const top = o => put(t, el('div', 'kw', btn('kwb', () => d1.toggle(), el('small', '', `${on.length} akun, total saldo `, el('i', 'cv' + (o ? ' up' : ''))), el('b', 'num', rp(w.cash))), link('Atur urutan', () => urutkan(M.urut(w.accs.filter(a => w.bal[a.id]))))));
    return { a: [t, el('section', 'gs', d1.box, cap), det], b: [inv, el('section', 'gs', head('Investments', 'Perbarui harga', click('priceBtn')), d2.box, btn('gbig', click('assetAdd'), 'Tambah aset'), ...invTools(S)), nol], fill() {
      w = wealth(); on = M.urut(w.accs.filter(a => w.bal[a.id])); const off = w.accs.filter(a => !w.bal[a.id]); d1.box.classList.toggle('hide', !on.length); say(d1.open());
      d1.set(on.map(a => { const f = M.of(a.id, a.name), g = w.goal(a.id); return { id: a.id, name: a.name, acc: a, jenis: f.jenis, val: rp(w.bal[a.id]), sub: g ? g.name : '', f }; }));
      put(inv, el('div', 'kpair flat', tile('Bebas dipakai', rp(w.cash - w.heldSum), `disisihkan ${short(w.heldSum)}`), tile('Total net worth', rp(w.net), `investasi ${short(w.invest)}`)));
      put(nol, off.length ? el('section', 'gs', head(`Empty Accounts, ${off.length}`), ...off.map(a => btn('gline', ofAcc(a.id), el('span', '', a.name), el('span', 'num', '0')))) : null);
      const J = { stock: 'Saham', fund: 'Reksa dana', crypto: 'Kripto', gold: 'Emas', other: 'Aset' }; d2.box.classList.toggle('hide', !w.inv.length);
      if (w.inv.length) d2.set(M.urut(w.inv.map(i => ({ id: 'i' + i.a.id, name: i.a.name, jenis: `${J[i.a.type]}, ${i.a.qty.toLocaleString('id-ID', { maximumFractionDigits: 8 })}${i.a.type === 'gold' ? ' g' : i.a.type === 'stock' ? ' lot' : ''}`, val: rp(i.v), sub: gainTxt(i), f: { m: M.ASET[i.a.type][0], w: M.ASET[i.a.type][1] }, tap: i.edit }))));
    } };
  };
  // ========== Bills: tumpukan, tiap kartu menunjukkan sisa saldo setelah tagihan itu
  P.bills = S => {
    const t = dyn(), a = dyn(), b = dyn(); let near = '';
    return { a: [t, a, el('section', 'gs two', btn('gbig', click('billAdd'), 'Tambah tagihan')), S('payMsg')], b: [b], fill() {
      const d = dues(); const nk = d.un[0] ? 'u' + d.un[0].b.id + d.un[0].d.month : ''; if (nk && nk !== near) (open.bills = open.bills || new Set()).add(nk); near = nk; let run = d.free;
      const X = (u, k, i, n, left) => ({ key: k + u.b.id + u.d.month, name: u.b.name, sub: `${dm(u.d.date)}, ${days(u.n)}`, cls: k === 'u' && !i ? 'near' : '', val: left === undefined ? num(u.b.amount) : el('span', 'dv', num(u.b.amount), el('small', left < 0 ? 'neg' : '', `sisa ${num(left)}`)), t: n > 1 ? 1 - i / (n - 1) : .4, body: () => [el('div', 'line', el('span', '', 'Dibayar dari'), el('b', '', d.acc(u.b.account_id))), el('div', 'wa', btn('by', () => A.pay(u.b, u.d), 'Bayar'), btn('', () => A.fillBill(u.b), 'Ubah'))] });
      put(t, el('section', 'gs wtop', el('small', '', 'Sisa setelah semua tagihan'), el('b', 'num wbig', rp(d.left)), el('p', '', `gajian ${days(L.daysBetween(d.t, d.pay))}`)));
      put(a, el('div', 'mulai', el('span', '', 'Bebas dipakai sekarang'), el('b', 'num', num(d.free))), d.un.length ? pile('bills', d.un.map((u, i) => X(u, 'u', i, d.un.length, run -= u.b.amount)), ['Belum dibayar', rp(d.due)]) : el('p', 'ghint', 'Semua tagihan sampai gajian sudah dibayar.'));
      put(b, d.found.length ? [head('Recurring'), pile('bills', d.found.map(f => ({ key: 'f' + f.key, name: f.name, sub: `${f.count}× tiap bulan`, val: num(f.amount), force: true, t: .1, body: () => el('div', 'wa', btn('by', () => A.addBill(f), 'Jadikan tagihan'), btn('', () => d.no(f), 'Bukan tagihan')) })))] : null, d.later.length ? [head('Next Period'), pile('bills', d.later.map((u, i) => X(u, 'l', i, d.later.length + 2)))] : null, d.paid.length ? [head('Paid'), pile('bills', d.paid.map(p => ({ key: 'p' + p.t.id, name: p.b.name, sub: `dibayar ${dm(p.t.date)}`, val: num(p.t.amount), t: 0, body: () => el('div', 'wa', btn('', () => A.fillBill(p.b), 'Ubah tagihan'), btn('', () => A.edit(p.t), 'Ubah pembayaran')) })), ['Sudah dibayar', rp(d.done)])] : null);
    } };
  };
  // ========== Reports: kartu ringkasan, lalu lima pertanyaan yang jawabannya langsung terlihat
  P.report = S => {
    const t = dyn(), g = dyn('kgrid'), mood = dyn('moodbox'), list = el('section', 'gs kq'), Q = [['where', 'Ke mana uangnya?', [sec('Breakdown'), sec('Cash Flow')]], ['change', 'Apa yang berubah?', [sec('Category Movers'), sec('6-Month Trend')]], ['when', 'Kapan paling boros?', [sec('Spending Calendar'), sec('Daily Pattern')]], ['enough', 'Cukup sampai gajian?', [sec('Spending Pace'), S('safeBox')]], ['cut', 'Apa yang bisa dihemat?', [mood, sec('Insights'), sec('Top Transactions')]]];
    const cards = Q.map(([k, q, body]) => { const c = el('div', 'card qk'), ans = el('b', 'ans'), box = el('div', 'qb hide', ...body), h = btn('qh', () => { const on = !box.classList.toggle('hide'); c.classList.toggle('open', on); h.setAttribute('aria-expanded', on); if (on) dispatchEvent(new Event('resize')); }, el('span', '', el('small', '', q), ans), el('i', 'pm')); h.setAttribute('aria-expanded', 'false'); c.append(h, box); list.append(c); return { k, ans }; });
    return { a: [...ask.map(S), t, g], b: [list], fill() {
      const r = rep(), v = r.list.map(y => y.v).sort((a, b) => b - a), g0 = r.groups[0], mv = r.groups.slice().sort((a, b) => Math.abs(b.now - b.prev) - Math.abs(a.now - a.prev))[0], w = r.wd.slice().sort((a, b) => b.v - a.v)[0], k = n => r.kpi.find(x => x[0].includes(n)), cats = {}; r.ex.forEach(x => { const c = r.cat(x.category_id).name; if (c !== 'Rent' && c !== 'Emergency Fund') cats[c] = (cats[c] || 0) + x.amount; });
      const felt = r.ex.filter(x => K.moods[x.id]), low = felt.filter(x => ['lelah', 'sesal'].includes(K.moods[x.id])), lc = {}; low.forEach(x => { const c = r.cat(x.category_id).name; lc[c] = (lc[c] || 0) + x.amount; }); const l0 = Object.entries(lc).sort((a, b) => b[1] - a[1])[0], c0 = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
      put(t, dark(`Pengeluaran ${r.name}`, rp(r.out), el('small', '', chSay(r)), bars(r.list.map((x, i) => ({ v: Math.min(x.v, v[1] || x.v), n: i % 5 ? '' : String(+x.d.slice(8)), on: x.d === r.top.d })))));
      put(g, tile('Masuk', rp(r.inc), r.inc ? `${pct(r.out, r.inc)}% terpakai` : ''), tile('Selisih', rp(r.inc - r.out), r.inc - r.out < 0 ? 'keluar lebih besar' : 'tersisa'), r.kpi.map(x => tile(x[0].replace(/^\S+ /, ''), x[1], x[2])));
      const say = { where: g0 && g0.now ? `${pct(g0.now, r.out)}% ke ${g0.name}` : 'Belum ada pengeluaran', change: mv && r.pout ? mv.now === mv.prev ? 'Hampir tidak ada' : `${mv.name} ${mv.now > mv.prev ? 'naik' : 'turun'} ${short(Math.abs(mv.now - mv.prev))}` : 'Belum ada pembanding', when: w && w.v ? `${w.name}, rata-rata ${short(w.v)}` : 'Belum terlihat', enough: k('Aman') ? `Jaga ${k('Aman')[1]} per hari` : 'Periode sudah selesai', cut: l0 ? `${l0[0]} saat lelah atau menyesal, ${short(l0[1])}` : c0 ? `${c0[0]}, sudah ${short(c0[1])}` : 'Belum ada data' }; cards.forEach(c => { c.ans.textContent = say[c.k]; });
      const MK = Object.keys(MOOD), mx = Math.max(1, ...MK.map(m => sum(felt.filter(x => K.moods[x.id] === m)))); put(mood, head('Spending by Mood'), felt.length ? MK.map(m => { const s = sum(felt.filter(x => K.moods[x.id] === m)); return el('div', 'ml', face(m), el('span', '', MOOD[m][0]), bar(s / mx, 'm-' + m), el('span', 'num', short(s))); }) : el('p', 'ghint', 'Beri rasa pada belanja lewat form atau History.'));
    } };
  };
};

// Kerangka History, Assets, Bills, Budget, Reports, dan form catat.
// Kontrol dan grafik asli dipinjam lewat slot(); angka dihitung dengan ledger.js, sama seperti aplikasinya.
window.Halaman = (() => {
  const K = Gaya.kit, { A, L, $, el, btn, sum, fmt, dm, rp, num, short, svg, add, icon, logo, head, row, bar, face, faces, top, MOOD } = K;
  const VIEWS = ['history', 'assets', 'bills', 'budget', 'report'], shells = {}, db = () => A.db(), ok = l => l.filter(Boolean), pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const long = d => fmt(d, { weekday: 'long', day: 'numeric', month: 'short' }), days = n => n < 0 ? `lewat ${-n} hari` : n === 0 ? 'hari ini' : `${n} hari lagi`;
  const link = (t, run) => btn('gl', run, t), click = id => () => $(id).click(), dyn = c => el('div', 'dyn ' + (c || '')), put = (n, ...l) => n.replaceChildren(...ok(l.flat(9)));
  const his = (o) => A.openHistory(o), ofAcc = id => () => his({ account: id, range: 'all' });
  const sec = (() => { const all = {}; document.querySelectorAll('#report .sec').forEach(s => { all[s.querySelector('h2').textContent] = s; }); return t => all[t]; })();
  const open = {}; // kartu yang sedang terbuka, per halaman
  const toggle = (v, k) => { const s = open[v] || (open[v] = new Set()); s.has(k) ? s.delete(k) : s.add(k); fill(v); };

  // ---------- data tiap halaman
  function hist() {
    const s = A.tx().state(), kinds = new Map(L.summaryTxs(db()).map(t => [t.id, t.type])), flow = l => ({ out: sum(l.filter(t => kinds.get(t.id) === 'expense')), in: sum(l.filter(t => kinds.get(t.id) === 'income')) }), groups = [];
    s.shown.forEach(t => { const g = groups[groups.length - 1]; if (g && g.d === t.date) g.l.push(t); else groups.push({ d: t.date, l: [t] }); });
    const byDay = {}; s.rows.forEach(t => { (byDay[t.date] = byDay[t.date] || []).push(t); });
    groups.forEach(g => Object.assign(g, flow(byDay[g.d])));
    const sorted = s.f.sort === 'new' || s.f.sort === 'old', draw = t => A.row(t, { date: !sorted, pick: s.pick, toggle: s.toggle });
    return { ...s, sorted, groups, flow, byDay, draw, ...flow(s.rows), more: s.rows.length > s.limit ? btn('gmore', () => A.tx().more(), `Tampilkan ${Math.min(100, s.rows.length - s.limit)} lagi`) : null, none: s.rows.length ? null : el('p', 'ghint', 'Tidak ada transaksi yang cocok.') };
  }
  function wealth() {
    const d = db(), t = A.today(), { start, end } = L.periodRange(L.periodOf(t, A.cut()), A.cut()), bal = L.balances(d.accounts, d.transactions), held = new Set(d.goals.map(g => g.account_id)), flow = {};
    d.accounts.forEach(a => { flow[a.id] = { in: 0, out: 0 }; });
    d.transactions.forEach(x => { if (x.date < start || x.date > end || x.type === 'adjust') return; if (x.type === 'transfer') { if (flow[x.to_account_id]) flow[x.to_account_id].in += x.amount; if (flow[x.account_id]) flow[x.account_id].out += x.amount; } else if (flow[x.account_id]) flow[x.account_id][x.type === 'income' ? 'in' : 'out'] += x.amount; });
    const accs = [...d.accounts].sort((a, b) => bal[b.id] - bal[a.id]), val = (a, p) => Math.round(a.qty * (a.type === 'stock' ? 100 : 1) * p), cards = [...document.querySelectorAll('#assetList .assetRow')];
    const inv = [...(d.assets || [])].sort((a, b) => val(b, b.price) - val(a, a.price)).map((a, i) => ({ a, v: val(a, a.price), gain: val(a, a.price) - val(a, a.buy), paid: val(a, a.buy), ic: { stock: '📈', fund: '🧺', crypto: '🪙', gold: '🥇' }[a.type] || '📦', edit: () => { cards[i].click(); $('assetForm').scrollIntoView({ block: 'center', behavior: 'smooth' }); } }));
    const cash = sum(accs.map(a => ({ amount: bal[a.id] }))), heldSum = accs.filter(a => held.has(a.id)).reduce((x, a) => x + bal[a.id], 0), invest = inv.reduce((x, i) => x + i.v, 0);
    return { bal, flow, accs, free: accs.filter(a => !held.has(a.id)), kept: accs.filter(a => held.has(a.id)), inv, cash, heldSum, invest, net: cash + invest, gain: inv.reduce((x, i) => x + i.gain, 0), goal: id => d.goals.find(g => g.account_id === id) };
  }
  const gainTxt = i => `${i.gain >= 0 ? '+' : '−'}${short(Math.abs(i.gain))} (${i.paid ? Math.round(i.gain / i.paid * 100) : 0}%)`;
  const NOT = 'bukukas-notbill', skip = () => { try { return JSON.parse(localStorage.getItem(NOT)) || []; } catch (e) { return []; } };
  function dues() {
    const d = db(), t = A.today(), { start, end } = L.periodRange(L.periodOf(t, A.cut()), A.cut()), un = [], paid = [], later = [];
    d.bills.forEach(b => {
      L.billDues(b, end).forEach(u => { const x = d.transactions.find(y => y.bill_id === b.id && y.bill_month === u.month); if (!x) un.push({ b, d: u, n: L.daysBetween(t, u.date) }); else if (x.date >= start) paid.push({ b, t: x }); });
      d.transactions.filter(x => x.bill_id === b.id && x.date >= start && x.bill_month > end.slice(0, 7)).forEach(x => paid.push({ b, t: x }));
      const nx = L.billDues(b, L.addDays(end, 62)).find(x => x.date > end && !d.transactions.some(y => y.bill_id === b.id && y.bill_month === x.month)); if (nx) later.push({ b, d: nx, n: L.daysBetween(t, nx.date) });
    });
    const by = (a, b) => a.d.date.localeCompare(b.d.date); un.sort(by); later.sort(by);
    const w = wealth(), due = un.reduce((x, u) => x + u.b.amount, 0), done = paid.reduce((x, p) => x + p.t.amount, 0);
    return { un, paid, later, due, done, start, end, t, pay: L.addDays(end, 1), free: w.cash - w.heldSum, left: w.cash - w.heldSum - due, accs: w.accs, bal: w.bal, acc: id => (d.accounts.find(a => a.id === id) || {}).name || '', cat: id => d.categories.find(c => c.id === id) || {},
      found: L.recurring(d.transactions, d.categories, t, d.bills, skip()), no: f => { try { localStorage.setItem(NOT, JSON.stringify(skip().concat(f.key))); } catch (e) {} A.show('bills'); } };
  }

  function plan() {
    const F = K.facts(), d = F.db, unpaid = F.due.map(u => u.bill), hit = (b, c) => b.scope === 'total' || (b.scope === 'bucket' ? L.bucketOf(c) === b.name : b.scope === 'group' ? c.grp === b.name : c.name === b.name), ORD = { total: 0, bucket: 1, group: 2, category: 3 };
    const rows = [...d.budgets].sort((a, b) => ORD[a.scope] - ORD[b.scope] || b.amount - a.amount).map(b => {
      const save = b.scope === 'bucket' && b.name === 'Tabungan', x = save ? { used: L.netSaving(d, t => t.date >= F.start && t.date <= F.end).net, state: 'save' } : L.budgetState(d, b.amount, F.ex.filter(t => hit(b, F.cat(t.category_id))), unpaid.filter(u => hit(b, F.cat(u.category_id))), F.t, F.start, F.end), c = d.categories.find(k => k.name === b.name) || {};
      const say = { over: `Lewat ${rp(x.used - b.amount)}`, bills: `Akan lewat ${rp(-(x.rest || 0))} setelah tagihan`, fast: 'Lebih cepat dari waktunya', paid: 'Tagihan rutin sudah dibayar', late: 'Hampir habis, sesuai waktunya', ok: 'Aman', save: x.used >= b.amount ? 'Target tercapai' : `Kurang ${rp(b.amount - x.used)}` }[x.state];
      return { b, x, save, say, r: x.used / b.amount, left: b.amount - x.used, name: b.scope === 'total' ? 'Total pengeluaran' : b.name, bad: ['over', 'bills'].includes(x.state), warn: x.state === 'fast', go: () => A.plan().openBudget(b, F.start, F.end), ic: () => { const i = el('span', 'gi'); i.append(b.scope === 'total' ? '💰' : b.scope === 'bucket' ? { Kebutuhan: '🏠', Keinginan: '🎈', Tabungan: '🎯' }[b.name] : Charts.icon(b.name, c.grp || b.name)); return i; } };
    });
    const edit = [...document.querySelectorAll('#goalList .budget')].map(c => c.querySelectorAll('.actions button'));
    const goals = d.goals.map((g, i) => ({ g, have: L.goalSaved(g, d.accounts, d.transactions), edit: () => edit[i][0].click(), put: () => { const from = F.accs.find(a => a.id !== g.account_id); add('transfer', { acc: from && from.id, to: g.account_id }); } }));
    const cap = F.safe.budget; return { F, rows, goals, cap, free: cap ? cap.amount - F.safe.spent - (F.safe.capBills || 0) : F.safe.perDay * F.left, time: rows.find(r => r.x.time) ? rows.find(r => r.x.time).x.time : 0, low: rows.filter(r => r.bad || r.warn) };
  }
  const planBtns = () => el('section', 'gs two', btn('gbig', click('budgetAdd'), 'Atur anggaran'), btn('gbig', click('ruleAdd'), 'Bagi 50/30/20'));
  function rep() {
    const R = A.report(), t = A.today(), cat = id => R.data.categories.find(c => c.id === id) || {}, len = L.daysBetween(R.start, R.end) + 1, run = t > R.end ? len : t < R.start ? 0 : L.daysBetween(R.start, t) + 1, until = run < len ? L.addDays(R.prevStart, Math.max(run, 1) - 1) : '9999';
    const mine = R.txs.filter(x => x.period === R.m), ex = mine.filter(x => x.type === 'expense'), inc = mine.filter(x => x.type === 'income'), pv = R.txs.filter(x => x.period === R.prevM && x.date <= until), pex = pv.filter(x => x.type === 'expense');
    const g = {}; ex.forEach(x => { const k = cat(x.category_id).grp || 'Others'; (g[k] = g[k] || { name: k, now: 0, prev: 0, n: 0, cats: {} }).now += x.amount; g[k].n++; const c = cat(x.category_id).name; g[k].cats[c] = (g[k].cats[c] || 0) + x.amount; }); pex.forEach(x => { const k = cat(x.category_id).grp || 'Others'; (g[k] = g[k] || { name: k, now: 0, prev: 0, n: 0, cats: {} }).prev += x.amount; });
    const list = Array.from({ length: run }, (_, i) => { const d = L.addDays(R.start, i); return { d, v: sum(ex.filter(x => x.date === d)) }; }), wd = Array.from({ length: 7 }, (_, i) => { const l = list.filter(x => (new Date(x.d + 'T00:00').getDay() + 6) % 7 === i), ids = new Set(l.map(x => x.d)), v = sum(ex.filter(x => ids.has(x.date) && !['Rent', 'Emergency Fund'].includes(cat(x.category_id).name))); return { name: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'][i], v: l.length ? v / l.length : 0, n: l.length }; });
    const months = [5, 4, 3, 2, 1, 0].map(n => { const m = L.shiftMonth(R.trendM, -n); return { m, name: fmt(m + '-15', { month: 'short' }), ...L.monthSummary(R.all, m) }; }), out = sum(ex), pout = sum(pex);
    return { R, ex, inc: sum(inc), out, pout, pin: sum(pv.filter(x => x.type === 'income')), groups: Object.values(g).sort((a, b) => b.now - a.now), list, wd, months, run, len, cat, ch: pout ? Math.round((out - pout) / pout * 100) : null, top: list.reduce((a, b) => b.v > a.v ? b : a, { v: 0, d: R.start }), name: R.custom ? 'rentang ini' : fmt(R.m + '-15', { month: 'long' }), kpi: [...document.querySelectorAll('#kpis .card')].map(c => [...c.children].map(x => x.textContent)) };
  }
  const chSay = r => r.ch === null ? 'Belum ada pembanding' : r.ch === 0 ? 'Sama dengan periode lalu' : `${Math.abs(r.ch)}% ${r.ch < 0 ? 'lebih hemat' : 'lebih boros'} dari periode lalu`;
  const ask = ['rHead', 'sampleBtn', 'sampleNote', 'pdfMsg']; // selalu ada di Reports
  const hctl = ['accountCard', 'search', 'txNav', 'range', 'activeChips', 'claimRecap'];

  const P = {};
  const invTools = S => [S('priceMsg'), S('assetForm')];

  // Lingkaran rapat: yang terbesar di tengah, berikutnya di tempat kosong terdekat
  const MK = Object.keys(MOOD), mood = t => K.moods[t.id];
  P.history = S => {
    const bar_ = dyn('mfil'), say = dyn(), list = dyn(); let m = '', pick = '';
    return { a: [S('accountCard'), S('search'), S('txNav'), S('range'), S('activeChips'), bar_, say], b: [S('pickHead'), S('claimRecap'), list], fill() {
      const h = hist(), isEx = t => t.type === 'expense' && !L.isClaim(t), cnt = k => h.rows.filter(t => isEx(t) && (k === 'none' ? !mood(t) : mood(t) === k)), F = (k, n, f) => { const b = btn(m === k ? 'on' : '', () => { m = m === k ? '' : k; fill('history'); }, f, el('small', '', n), el('b', 'num', String(cnt(k).length))); b.setAttribute('aria-pressed', m === k); return b; };
      put(bar_, MK.map(k => F(k, MOOD[k][0], face(k))), F('none', 'Belum', face(null))); const pass = t => !m || (isEx(t) && (m === 'none' ? !mood(t) : mood(t) === m)), hit = m ? cnt(m) : [];
      put(say, m ? el('p', 'note', `${hit.length} belanja ${m === 'none' ? 'belum diberi rasa' : 'saat ' + MOOD[m][0].toLowerCase()}, jumlahnya ${rp(sum(hit))}.`) : el('p', 'note', `Keluar ${rp(h.out)}, masuk ${rp(h.in)}.`));
      const R = t => { if (!isEx(t) || h.pick) return h.draw(t); const on = pick === t.id, b = btn('fb', () => { pick = on ? '' : t.id; fill('history'); }, face(mood(t) || null)); b.setAttribute('aria-label', mood(t) ? `Rasa: ${MOOD[mood(t)][0]}. Ubah` : 'Beri rasa'); return el('div', 'fr', h.draw(t), b, on ? faces(t, () => { pick = ''; }) : null); };
      const gs = h.groups.map(g => ({ ...g, l: g.l.filter(pass) })).filter(g => g.l.length); put(list, h.sorted ? gs.map(g => el('section', 'card hg', el('div', 'gh', el('b', '', long(g.d)), el('span', 'num', g.out ? '−' + num(g.out) : '')), ...g.l.map(R))) : h.shown.filter(pass).map(R), !gs.length && h.rows.length ? el('p', 'ghint', 'Tidak ada belanja dengan rasa ini di transaksi yang tampil.') : null, h.none, h.more);
    } };
  };
  const dark = (t, v, ...n) => el('section', 'gs kcard', el('small', '', t), el('b', 'num kbig', v), ...ok(n)), kb = (c, t, run) => btn(c, run, t), tile = (t, v, s, run, ...n) => { const b = run ? btn('ktile', run) : el('div', 'ktile'); b.append(el('small', '', t), el('b', 'num', v), ...ok(n), el('small', '', s)); return b; };

  P.budget = S => {
    const t = dyn(), g1 = dyn('kgrid'), g = dyn('kst');
    return { a: [t, el('section', 'gs', head('Budgets'), g1), planBtns()], b: [el('section', 'gs', head('Savings Goals', 'Tambah target', click('goalAdd')), g)], fill() {
      const p = plan(); put(t, dark('Sisa untuk belanja', rp(p.free), p.cap ? bar(p.F.safe.spent / p.cap.amount, 'lime') : null, el('div', 'gh', el('small', '', `${rp(p.F.safe.perDay)} per hari`), el('small', '', `${p.F.left} hari lagi`))));
      put(g1, p.rows.map(r => { const m = el('b', 'mk'), q = bar(r.r, r.bad ? 'over' : r.warn ? 'warn' : ''); if (r.x.time) { m.style.left = r.x.time * 100 + '%'; q.append(m); } return btn('ktile' + (r.bad ? ' bad' : ''), r.go, el('span', 'bt', r.ic(), el('span', '', r.name)), el('b', 'num', (r.left < 0 ? '−' : '') + rp(Math.abs(r.left))), q, el('small', r.bad || r.warn ? 'soon' : '', r.bad || r.warn || r.save ? r.say : `dari ${short(r.b.amount)}`)); }), p.rows.length ? null : el('p', 'ghint', 'Belum ada anggaran.'));
      put(g, p.goals.map(x => el('div', 'kgoal', el('b', '', x.g.name), el('span', 'num', x.g.target ? `${rp(x.have)} dari ${rp(x.g.target)}` : rp(x.have)), bar(x.g.target ? x.have / x.g.target : 0), el('span', 'num kp', x.g.target ? pct(x.have, x.g.target) + '%' : ''), el('div', 'kacts lite two2', kb('k1', 'Setor', x.put), kb('', 'Ubah', x.edit)))), p.goals.length ? null : el('p', 'ghint', 'Belum ada target tabungan.'));
    } };
  };
  const bars = (l, on) => { const mx = Math.max(...l.map(x => x.v), 1); return el('div', 'mb', ...l.map((x, i) => { const b = el('i', x.on ? 'on' : ''); b.style.height = Math.max(4, x.v / mx * 100) + '%'; return el('span', '', el('span', 'col', b), el('small', '', x.n)); })); };
  function pile(v, list, foot) { // [{key, name, val, sub, t, body(), fill}]
    const n = list.length, o = open[v] || (open[v] = new Set()); return el('section', 'gs stack', ...list.map((x, i) => { const on = x.force || o.has(x.key), c = el('div', 'wc ' + (x.cls || '') + (on ? ' open' : '') + (x.sub ? ' tall' : '')); c.style.setProperty('--t', x.t === undefined ? n > 1 ? i / (n - 1) : 0 : x.t); if (x.fill !== undefined) { const f = el('i', 'wf'); f.style.width = Math.min(100, Math.max(0, x.fill * 100)) + '%'; c.append(f); c.classList.add('hasf'); } const h = btn('wh', () => toggle(v, x.key), el('span', '', x.name, x.sub ? el('small', '', x.sub) : ''), el('b', 'num', x.val)); h.setAttribute('aria-expanded', !!on); c.append(h); if (on) c.append(el('div', 'wbody', ...ok([x.body()].flat()))); return c; }), foot ? el('div', 'wall', el('span', '', foot[0]), el('b', 'num', foot[1])) : null);
  }

  if (window.Tambah) window.Tambah(P, { K, A, L, $, el, btn, sum, dm, rp, num, short, add, logo, head, bar, face, MOOD, dyn, put, days, link, click, ofAcc, sec, wealth, dues, rep, pile, tile, dark, kb, bars, pct, gainTxt, open, fill, ask, invTools, chSay });
  // ---------- kerangka: pasang susunan sesuai gaya, isi ulang setiap halaman asli digambar ulang
  const park = el('div'); park.id = 'gpark'; document.body.append(park); const lent = {};
  const ph = document.querySelector('#history .pickHead'); ph.id = 'pickHead';
  function shell(v) {
    if (shells[v]) return shells[v];
    lent[v] = []; const S = id => { const n = $(id); lent[v].push(n); return n; }, x = P[v](S), box = el('div', 'gp ' + v, el('div', 'ga', ...ok(x.a)), el('div', 'gb', ...ok(x.b))); $(v).prepend(box); return shells[v] = { box, fill: x.fill };
  }
  function fill(v) { const l = v ? [v] : VIEWS; l.forEach(k => { if ($(k).classList.contains('hide')) return; if (k === 'report' && !A.report()) return; shell(k).fill(); }); form(); }
  const wait = new Set(); let due = false; const later = v => { wait.add(v); if (!due) { due = true; queueMicrotask(() => { due = false; const l = [...wait]; wait.clear(); l.forEach(fill); }); } };
  const watch = (v, ...ids) => ids.forEach(id => new MutationObserver(() => later(v)).observe($(id), { childList: true }));
  watch('history', 'list'); watch('assets', 'assetAccounts'); watch('bills', 'billList'); watch('budget', 'budgetList', 'goalList'); watch('report', 'biggest', 'kpis');
  VIEWS.forEach(v => new MutationObserver(() => later(v)).observe($(v), { attributes: true, attributeFilter: ['class'] }));

  // ---------- form catat
  const fx = el('div'); fx.id = 'gform'; const amt = document.querySelector('#form .amtBox'); amt.after(fx); window.formMood = null;
  function form() {
    const ty = $('form').dataset.type, acc = db().accounts.find(a => a.id === $('account').value), c = db().categories.find(x => x.id === $('category').value), to = db().accounts.find(a => a.id === $('to').value), ed = $('formTitle').textContent.startsWith('Edit');
    if (ty === 'expense' && !ed) put(fx, el('div', 'faces', ...MK.map(m => { const b = btn(window.formMood === m ? 'on' : '', () => { window.formMood = window.formMood === m ? null : m; form(); }, face(m), el('small', '', MOOD[m][0])); b.setAttribute('aria-pressed', window.formMood === m); return b; })));
    else fx.replaceChildren();
  }
  ['account', 'category', 'to'].forEach(i => $(i).addEventListener('change', () => setTimeout(form))); new MutationObserver(form).observe($('form'), { attributes: true, attributeFilter: ['data-type'] }); new MutationObserver(() => { if ($('app').classList.contains('hide')) setTimeout(() => { window.formMood = null; }, 400); setTimeout(form); }).observe($('app'), { attributes: true, attributeFilter: ['class'] }); $('suggest').addEventListener('click', () => setTimeout(form), true); $('catTiles').addEventListener('click', () => setTimeout(form));
  fill(); form();
  return { fill, restyle: () => { fill(); form(); const s = document.querySelector('#settings .setRow small'); if (s) s.textContent = document.documentElement.dataset.theme === 'dark' ? 'Gelap' : 'Terang'; } };
})();
