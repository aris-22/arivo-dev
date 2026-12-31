// Form catat: nominal memakai papan ketik perangkat, kategori tersering, akun terakhir dipakai, dan isi tombol Simpan.
// Nilai tetap disimpan di #amount, #category, #account, #to, dan #date; berkas ini hanya mengatur tampilannya.
window.Catat = function (ctx) {
  const { $, el } = ctx;
  const touch = matchMedia('(pointer:coarse)'), slim = matchMedia('(max-width:719px)'), roomy = matchMedia('(min-width:720px) and (min-height:600px)');
  const panel = $('app').querySelector('.catat');
  const num = n => (n < 0 ? '-' : '') + 'Rp' + Math.abs(n).toLocaleString('id-ID');
  const hasMath = s => /\d[-+×÷]/.test(s);
  let ownAcc = false; // akun sudah dipilih sendiri, jangan ditimpa saat jenis diganti

  // ---------- tombol hitung: papan angka HP tidak punya tanda hitung
  function press(key) {
    const box = $('amount'), at = box.selectionStart === null ? box.value.length : box.selectionStart, end = box.selectionEnd === null ? at : box.selectionEnd, out = Ledger.groupMath(box.value.slice(0, at) + key + box.value.slice(end), at + key.length);
    box.value = out.text; box.focus({ preventScroll: true }); box.setSelectionRange(out.pos, out.pos);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const NAMES = { '+': 'Tambah', '-': 'Kurang', '×': 'Kali', '÷': 'Bagi', '000': 'Tambah tiga nol' };
  $('ops').replaceChildren(...['+', '-', '×', '÷', '000'].map(k => {
    const b = el('button', '', k === '-' ? '−' : k); b.type = 'button'; b.setAttribute('aria-label', NAMES[k]);
    b.onmousedown = ev => ev.preventDefault(); // papan ketik tetap terbuka
    b.onclick = () => press(k); return b;
  }));

  // ---------- kategori dan akun tujuan memakai pemilih bersama (pilih.js)
  const P = ctx.pilih;
  const choose = id => value => { $(id).value = value; $(id).dispatchEvent(new Event('change', { bubbles: true })); $('msg').textContent = ''; };
  const targets = () => ctx.db().accounts.filter(a => a.id !== $('account').value);
  const groups = () => [...$('category').querySelectorAll('optgroup')].map(g => [g.label, [...g.querySelectorAll('option')].map(o => P.cat(o.value)).filter(Boolean)]);
  const searchCats = () => { $('amount').blur(); P.open({ title: 'Semua kategori', groups: groups(), value: $('category').value, pick: choose('category'), extra: { id: 'new', name: 'Kategori baru', icon: () => el('span', 'pickIcon', '+') } }); };
  const allCats = () => dek.open('cat') || searchCats();
  const allTargets = () => dek.open('to') || P.open({ title: 'Transfer ke', search: 'Cari akun', groups: [['', targets().map(P.accItem)]], value: $('to').value, pick: choose('to') });
  const dek = Dek({ $, el, pilih: P, panel, rp: ctx.rp, db: ctx.db, today: ctx.today, type: ctx.type, editing: ctx.editing, split: ctx.split, choose, groups, targets, search: searchCats, sync: () => sync() });
  P.via.account = () => dek.open('acc');
  const count = () => roomy.matches ? 9 : 4;

  // ---------- akun awal: BTN (bale), selain itu akun yang terakhir dipakai untuk jenis ini
  const mainAcc = () => { const list = ctx.db().accounts; return list.find(a => /\bbtn\b/i.test(a.name)) || list.find(a => /\bbale\b/i.test(a.name)); };
  function lastOf(kind) {
    let hit = null;
    ctx.db().transactions.forEach(t => { if (t.type === kind && !(t.tags || []).includes('teman') && t.date <= ctx.today() && (!hit || t.date >= hit.date)) hit = t; });
    return hit;
  }
  function defaults() {
    if (ctx.editing()) return;
    const has = id => ctx.db().accounts.some(a => a.id === id), kind = ctx.type(), last = lastOf(kind === 'adjust' ? 'expense' : kind);
    const main = mainAcc();
    if (!ownAcc && main) $('account').value = main.id;
    else if (last && !ownAcc && has(last.account_id)) $('account').value = last.account_id;
    if (kind === 'transfer' && last && has(last.to_account_id)) $('to').value = last.to_account_id;
    apart();
  }
  const apart = () => { if ($('to').value === $('account').value) { const t = targets()[0]; if (t) $('to').value = t.id; } };
  $('account').addEventListener('change', () => { ownAcc = true; if (!ctx.editing()) apart(); sync(); });
  $('to').addEventListener('change', () => sync());
  $('date').addEventListener('change', () => sync());
  $('dateBox').onclick = ev => { if (dek.on()) { ev.preventDefault(); return void dek.open('date'); } try { $('date').showPicker(); } catch (e) {} };

  // ---------- menyamakan tampilan dengan isi form
  function dateText(d) {
    if (!d) return 'Pilih tanggal';
    const gap = Ledger.daysBetween(d, ctx.today());
    return gap === 0 ? 'Hari ini' : gap === 1 ? 'Kemarin' : new Date(d + 'T00:00').toLocaleDateString('id-ID', { ...(dek.on() ? {} : { weekday: 'short' }), day: 'numeric', month: 'short', ...(d.slice(0, 4) !== ctx.today().slice(0, 4) ? { year: 'numeric' } : {}) });
  }
  // Catatan yang sama di tanggal yang sama: hanya info, karena belanja kembar (KRL pulang-pergi) memang wajar
  function twins(type, value) {
    $('budgetHint').querySelectorAll('.twin').forEach(x => x.remove());
    const v = $('vendor').value.trim().toLowerCase(), c = $('category').value; if (ctx.editing() || !(value > 0) || (type !== 'expense' && type !== 'income') || (!v && !c)) return;
    const same = ctx.db().transactions.filter(t => t.type === type && t.amount === value && t.date === $('date').value && (v ? (t.vendor || '').toLowerCase() === v : t.category_id === c));
    if (same.length) $('budgetHint').append(el('div', 'mute twin', `ℹ️ ${same[0].vendor || (ctx.db().categories.find(x => x.id === c) || {}).name} ${num(value)} sudah tercatat${same.length > 1 ? ` ${same.length} kali` : ''} di tanggal ini`));
  }
  // Lebar kolom mengikuti isinya; saat menghitung, hasilnya yang tampil besar
  function showAmount() {
    const raw = $('amount').value, math = hasMath(raw), part = math ? Ledger.amountOf(raw.replace(/[-+×÷]+$/, '')) : null, box = $('amount').closest('.amtBox');
    $('amtSize').textContent = raw || '0'; box.classList.toggle('math', math);
    const big = math ? (part === null ? '–' : Math.abs(part).toLocaleString('id-ID')) : raw; box.classList.toggle('long', big.length > 9);
    $('amtCalc').replaceChildren(...(math ? [el('small', '', part < 0 ? '-Rp' : 'Rp'), big] : []));
  }
  $('amount').addEventListener('input', showAmount);
  $('amount').closest('.amtBox').addEventListener('click', ev => { if (!ev.target.closest('button,input')) focus(); });
  function sync() {
    const type = ctx.type(), old = ctx.editing(), raw = $('amount').value, value = Ledger.amountOf(raw), cat = type === 'expense' || type === 'income';
    showAmount();
    panel.classList.toggle('editing', !!old);
    const info = dek.info(); $('amtTip').classList.toggle('info', !!info);
    $('amtTip').textContent = info || (type === 'adjust' ? (old ? 'Selisih penyesuaian' : 'Saldo sebenarnya sekarang') : raw ? '' : $('suggestWrap').classList.contains('hide') ? 'Ketik nominal' : 'Ketik nominal, atau pilih yang sering dicatat');
    [...$('types').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.t === type));
    if (cat) P.tiles($('catTiles'), groups().flatMap(g => g[1]), $('category').value, count(), choose('category'), allCats);
    if (type === 'transfer') P.tiles($('toTiles'), targets().map(a => ({ ...P.accItem(a), name: 'ke ' + a.name })), $('to').value, count(), choose('to'), allTargets);
    const acc = ctx.db().accounts.find(a => a.id === $('account').value);
    $('dateText').textContent = dateText($('date').value);
    const adjust = type === 'adjust' && !old; $('adjBox').classList.toggle('hide', !adjust);
    let diff = 0;
    if (adjust && acc) {
      const book = Ledger.balances(ctx.db().accounts, ctx.db().transactions)[acc.id]; diff = value === null ? 0 : value - book;
      $('adjBook').textContent = num(book); $('adjDiff').textContent = raw && value !== null ? (diff > 0 ? '+' : '') + num(diff) : '–';
    }
    twins(type, value);
    const need = adjust ? (!raw || value === null ? 'Isi saldo sebenarnya' : !diff ? 'Saldo sudah cocok' : '') : type !== 'adjust' && !(value > 0) ? 'Isi nominal' : cat && !old && !$('category').value ? 'Pilih kategori' : '';
    // Bagian kedua disembunyikan saat tombolnya sempit (sebaris dengan tombol hitung)
    const [main, rest] = need ? (need === 'Isi saldo sebenarnya' ? ['Isi saldo', ' sebenarnya'] : [need, '']) : old ? ['Simpan', ' perubahan'] : adjust ? ['Sesuaikan', ' saldo ' + (acc ? acc.name : '')] : ['Simpan', ' ' + num(value)];
    $('saveBtn').replaceChildren(main, el('small', '', rest));
    $('saveBtn').classList.toggle('idle', !!need); dek.sync();
  }
  // ---------- papan ketik HP: form mengikuti ruang yang tersisa, jadi Simpan tetap terlihat
  const view = window.visualViewport, root = document.documentElement;
  function fitView() {
    const open = !!view && touch.matches && view.scale < 1.05 && innerHeight - view.height > 120;
    if (dek.on()) dek.fit(open, open ? innerHeight - view.height : 0);
    panel.classList.toggle('kbd', open && !dek.on()); const money = open && !dek.on() && document.activeElement === $('amount'); panel.classList.toggle('money', money);
    $('vendor').placeholder = (money && slim.matches) || dek.on() ? 'Deskripsi' : 'Opsional'; $('fee').placeholder = (money && slim.matches) || dek.on() ? 'Biaya admin' : 'Opsional';
    if (open) { root.style.setProperty('--vt', view.offsetTop + 'px'); root.style.setProperty('--vh', view.height + 'px'); }
    else { root.style.removeProperty('--vt'); root.style.removeProperty('--vh'); }
  }
  if (view) { view.addEventListener('resize', fitView); view.addEventListener('scroll', fitView); }
  panel.addEventListener('focusin', fitView);
  // Tombol hitung hilang sedikit terlambat, supaya ketukan pertama ke kategori atau Simpan tidak meleset
  let hold = 0;
  $('amount').addEventListener('focus', () => { clearTimeout(hold); panel.classList.add('counting'); });
  $('amount').addEventListener('blur', () => { clearTimeout(hold); hold = setTimeout(() => dek.on() || panel.classList.remove('counting'), 300); });
  const mode = () => { panel.classList.toggle('touch', touch.matches); dek.mode(); fitView(); sync(); };
  [touch, slim, roomy].forEach(m => m.addEventListener('change', mode));
  // Dipanggil langsung dari ketukan, supaya iPhone mau membuka papan ketiknya
  const focus = () => { const a = $('amount'); a.focus({ preventScroll: true }); a.setSelectionRange(a.value.length, a.value.length); };
  const reset = () => { ownAcc = false; dek.reset(); };
  $('vendor').addEventListener('input', () => sync());
  return { share: dek.share, splitHere: dek.toggleShare, sync, defaults, reset, mode, focus, keepAccount: () => { ownAcc = true; } };
};
