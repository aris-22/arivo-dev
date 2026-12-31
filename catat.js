// Form catat: papan angka di layar sentuh, kategori tersering, akun terakhir dipakai, dan isi tombol Simpan.
// Nilai tetap disimpan di #amount, #category, #account, #to, dan #date; berkas ini hanya mengatur tampilannya.
window.Catat = function (ctx) {
  const { $, el } = ctx;
  const touch = matchMedia('(pointer:coarse)'), roomy = matchMedia('(min-width:720px) and (min-height:600px)');
  const panel = $('app').querySelector('.catat');
  const num = n => (n < 0 ? '-' : '') + 'Rp' + Math.abs(n).toLocaleString('id-ID');
  const hasMath = s => /\d[-+×÷]/.test(s);
  let ownAcc = false; // akun sudah dipilih sendiri, jangan ditimpa saat jenis diganti

  // ---------- papan angka
  function press(key) {
    const box = $('amount'); let s = box.value.replace(/\./g, '');
    if (key === 'del') s = s.slice(0, -1);
    else if (/[-+×÷]/.test(key)) { if (/\d/.test(s)) s = s.replace(/[-+×÷]$/, '') + key; else if (key === '-' && ctx.type() === 'adjust') s = '-'; }
    else {
      const tail = s.match(/\d*$/)[0];
      if (tail.length + key.length > 12 || s.length > 30) return;
      s = tail === '0' || !tail ? s.slice(0, s.length - tail.length) + (key === '000' ? '0' : key) : s + key;
    }
    box.value = Ledger.groupMath(s, 0).text;
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const NAMES = { del: 'Hapus satu angka', '+': 'Tambah', '-': 'Kurang', '×': 'Kali', '÷': 'Bagi' };
  $('keys').replaceChildren(...['1', '2', '3', 'del', '4', '5', '6', '+', '7', '8', '9', '-', '000', '0', '÷', '×'].map(k => {
    const b = el('button', NAMES[k] ? 'op' : '', k === 'del' ? '⌫' : k === '-' ? '−' : k); b.type = 'button';
    if (NAMES[k]) b.setAttribute('aria-label', NAMES[k]);
    b.onclick = () => press(k); return b;
  }));

  // ---------- kategori dan akun tujuan memakai pemilih bersama (pilih.js)
  const P = ctx.pilih;
  const choose = id => value => { $(id).value = value; $(id).dispatchEvent(new Event('change', { bubbles: true })); $('msg').textContent = ''; };
  const targets = () => ctx.db().accounts.filter(a => a.id !== $('account').value);
  const groups = () => [...$('category').querySelectorAll('optgroup')].map(g => [g.label, [...g.querySelectorAll('option')].map(o => P.cat(o.value)).filter(Boolean)]);
  const allCats = () => P.open({ title: 'Semua kategori', groups: groups(), value: $('category').value, pick: choose('category'), extra: { id: 'new', name: 'Kategori baru', icon: () => el('span', 'pickIcon', '+') } });
  const allTargets = () => P.open({ title: 'Transfer ke', search: 'Cari akun', groups: [['', targets().map(P.accItem)]], value: $('to').value, pick: choose('to') });
  const count = () => roomy.matches ? 7 : 3;

  // ---------- akun yang terakhir dipakai untuk jenis ini
  function lastOf(kind) {
    let hit = null;
    ctx.db().transactions.forEach(t => { if (t.type === kind && !(t.tags || []).includes('teman') && t.date <= ctx.today() && (!hit || t.date >= hit.date)) hit = t; });
    return hit;
  }
  function defaults() {
    if (ctx.editing()) return;
    const has = id => ctx.db().accounts.some(a => a.id === id), kind = ctx.type(), last = lastOf(kind === 'adjust' ? 'expense' : kind);
    if (last && !ownAcc && has(last.account_id)) $('account').value = last.account_id;
    if (kind === 'transfer' && last && has(last.to_account_id)) $('to').value = last.to_account_id;
    apart();
  }
  const apart = () => { if ($('to').value === $('account').value) { const t = targets()[0]; if (t) $('to').value = t.id; } };
  $('account').addEventListener('change', () => { ownAcc = true; if (!ctx.editing()) apart(); sync(); });
  $('to').addEventListener('change', () => sync());
  $('date').addEventListener('change', () => sync());
  $('dateBox').onclick = () => { try { $('date').showPicker(); } catch (e) {} };

  // ---------- menyamakan tampilan dengan isi form
  function dateText(d) {
    if (!d) return 'Pilih tanggal';
    const gap = Ledger.daysBetween(d, ctx.today());
    return gap === 0 ? 'Hari ini' : gap === 1 ? 'Kemarin' : new Date(d + 'T00:00').toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', ...(d.slice(0, 4) !== ctx.today().slice(0, 4) ? { year: 'numeric' } : {}) });
  }
  // Catatan yang sama di tanggal yang sama: hanya info, karena belanja kembar (KRL pulang-pergi) memang wajar
  function twins(type, value) {
    $('budgetHint').querySelectorAll('.twin').forEach(x => x.remove());
    const v = $('vendor').value.trim().toLowerCase(), c = $('category').value; if (ctx.editing() || !(value > 0) || (type !== 'expense' && type !== 'income') || (!v && !c)) return;
    const same = ctx.db().transactions.filter(t => t.type === type && t.amount === value && t.date === $('date').value && (v ? (t.vendor || '').toLowerCase() === v : t.category_id === c));
    if (same.length) $('budgetHint').append(el('div', 'mute twin', `ℹ️ ${same[0].vendor || (ctx.db().categories.find(x => x.id === c) || {}).name} ${num(value)} sudah tercatat${same.length > 1 ? ` ${same.length} kali` : ''} di tanggal ini`));
  }
  function sync() {
    const type = ctx.type(), old = ctx.editing(), raw = $('amount').value, value = Ledger.amountOf(raw), math = hasMath(raw), cat = type === 'expense' || type === 'income';
    $('amtBig').textContent = num(value || 0); $('amtBig').classList.toggle('empty', !raw); $('amtBig').classList.toggle('longNum', $('amtBig').textContent.length > 13);
    $('amount').classList.toggle('math', math);
    $('amtCalc').textContent = math ? (value === null ? 'Belum bisa dihitung' : '= ' + num(value)) : '';
    [...$('types').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.t === type));
    if (cat) P.tiles($('catTiles'), groups().flatMap(g => g[1]), $('category').value, count(), choose('category'), allCats);
    if (type === 'transfer') P.tiles($('toTiles'), targets().map(a => ({ ...P.accItem(a), name: 'ke ' + a.name })), $('to').value, count(), choose('to'), allTargets);
    const acc = ctx.db().accounts.find(a => a.id === $('account').value);
    $('accBadge').replaceChildren(...(acc ? [Brand.badge(acc.name, true)] : []));
    $('dateText').textContent = dateText($('date').value);
    const adjust = type === 'adjust' && !old; $('adjBox').classList.toggle('hide', !adjust);
    let diff = 0;
    if (adjust && acc) {
      const book = Ledger.balances(ctx.db().accounts, ctx.db().transactions)[acc.id]; diff = value === null ? 0 : value - book;
      $('adjBook').textContent = num(book); $('adjDiff').textContent = raw && value !== null ? (diff > 0 ? '+' : '') + num(diff) : '–';
    }
    twins(type, value);
    const noteOn = !touch.matches || !!$('note').value || panel.classList.contains('noted');
    $('noteWrap').classList.toggle('hide', !noteOn); $('noteChip').classList.toggle('hide', !touch.matches); $('noteChip').setAttribute('aria-pressed', noteOn);
    const need = adjust ? (!raw || value === null ? 'Isi saldo sebenarnya' : !diff ? 'Saldo sudah cocok' : '') : type !== 'adjust' && !(value > 0) ? 'Isi nominal' : cat && !old && !$('category').value ? 'Pilih kategori' : '';
    $('saveBtn').textContent = need || (old ? 'Simpan perubahan' : adjust ? 'Sesuaikan saldo ' + (acc ? acc.name : '') : 'Simpan ' + num(value));
    $('saveBtn').classList.toggle('idle', !!need);
  }
  $('noteChip').onclick = () => { const on = panel.classList.toggle('noted'); if (!on) $('note').value = ''; sync(); if (on) $('note').focus(); };

  // ---------- layar sentuh memakai papan angka, laptop memakai keyboard
  function mode() {
    panel.classList.toggle('pad', touch.matches); panel.classList.toggle('kb', !touch.matches);
    $('amount').setAttribute('inputmode', touch.matches ? 'none' : 'numeric'); sync();
  }
  touch.addEventListener('change', mode); roomy.addEventListener('change', sync);
  // Papan ketik HP terbuka: papan angka disembunyikan dulu. Jeda singkat supaya ketukan ke Simpan tidak meleset.
  let wait = 0;
  const words = t => touch.matches && t.matches('#vendor,#note,#newCat,#fee');
  panel.addEventListener('focusin', ev => { clearTimeout(wait); panel.classList.toggle('typing', words(ev.target)); });
  panel.addEventListener('focusout', () => { clearTimeout(wait); wait = setTimeout(() => panel.classList.remove('typing'), 180); });
  // Mengetuk nominal menutup papan ketik HP dan memunculkan papan angka lagi
  panel.querySelector('.amtBox').addEventListener('click', () => { if (touch.matches && words(document.activeElement)) document.activeElement.blur(); });
  new MutationObserver(() => { if (!$('app').classList.contains('hide') && !touch.matches && !ctx.editing()) setTimeout(() => $('amount').focus(), 0); }).observe($('app'), { attributes: true, attributeFilter: ['class'] });
  const reset = () => { ownAcc = false; panel.classList.remove('noted', 'typing'); };
  $('vendor').addEventListener('input', () => sync());
  return { sync, defaults, reset, mode, keepAccount: () => { ownAcc = true; } };
};
