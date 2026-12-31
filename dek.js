// Form catat di HP tegak: bagian atas diam, area papan ketik di bawah berganti isi (akun, tanggal, kategori, lainnya, patungan).
// Nilai tetap di <select>/<input> aslinya; berkas ini hanya menata layar dan pilihannya.
window.Dek = function (ctx) {
  const { $, el, pilih: P, panel, rp } = ctx;
  const touch = matchMedia('(pointer:coarse)'), fits = matchMedia('(max-width:719px) and (min-height:560px) and (orientation:portrait)');
  const root = document.documentElement, box = $('zoneBody'), more = $('zoneMore'), TEXT = ['vendor', 'note'], KEY = 'arivo-kb2';
  let on = false, zone = 'more', own = false, month = '', share = null, live = 0;
  const button = (cls, text, run) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = run; return b; };
  const typing = () => { const a = document.activeElement; return !!a && a.matches('input:not([type=checkbox]):not([type=date])') && panel.contains(a); };

  // Bagian yang pindah tempat saat mode ini aktif, dan kembali ke asalnya di layar lain
  const moved = [[$('budgetHint'), () => $('amount').closest('.amtBox')], [panel.querySelector('.extras'), () => more], [$('friendPayWrap'), () => more], [panel.querySelector('.editRow'), () => more]]
    .map(([node, to]) => { const mark = document.createComment(''); node.before(mark); return { node, to, mark }; });

  // ---------- tinggi layar tanpa papan ketik
  // Safari ikut mengecilkan innerHeight saat papan ketik terbuka, jadi tinggi penuhnya diingat selama ada isian yang aktif.
  let tall = 0, wide = 0;
  function full() {
    const a = document.activeElement, busy = !!a && a.matches('input:not([type=checkbox]),textarea'), now = Math.max(innerHeight, window.visualViewport ? visualViewport.height : 0);
    if (innerWidth !== wide) { wide = innerWidth; tall = now; }
    else if (now > tall || (!busy && now > tall - 120)) tall = now; // selisih besar tanpa isian aktif = papan ketik sedang turun
    if (on) root.style.setProperty('--full', tall + 'px');
    return tall;
  }

  // ---------- tinggi area bawah = tinggi papan ketik angka yang terakhir terukur
  function saved() { let n = 0; try { n = Number(localStorage.getItem(KEY)); } catch (e) {} return n > 200 && n < 520 ? n : Math.max(screen.width, screen.height) >= 800 ? 346 : 304; }
  const size = () => root.style.setProperty('--kb', Math.min(live || saved(), full() - 300) + 'px');
  function fit(open, height) {
    live = open ? height : 0;
    if (open && document.activeElement === $('amount')) try { localStorage.setItem(KEY, Math.round(height)); } catch (e) {}
    size();
  }

  // ---------- isi area bawah
  const title = (text, back, side) => { const h = el('div', 'zoneHead'); if (back) h.append(back); h.append(el('b', '', text)); if (side) h.append(side); return h; };
  function accounts(name, list, value, pick, back) {
    const db = ctx.db(), bal = Ledger.balances(db.accounts, db.transactions);
    return [title(name, back), ...list.map(a => {
      const b = button('zoneRow' + (a.id === value ? ' on' : ''), '', () => pick(a.id)), i = P.accItem(a).icon(); i.setAttribute('aria-hidden', 'true');
      b.setAttribute('aria-pressed', a.id === value); b.append(i, el('span', 'grow', a.name), el('span', 'num mute', rp(bal[a.id])), el('span', 'tick', a.id === value ? '✓' : '')); return b;
    })];
  }
  function categories() {
    const value = $('category').value, tile = x => { const b = button('pickTile' + (x.id === value ? ' on' : ''), '', () => ctx.choose('category')(x.id)), i = x.icon(); i.setAttribute('aria-hidden', 'true'); b.title = x.name; b.setAttribute('aria-pressed', x.id === value); b.append(i, el('span', '', x.name)); return b; };
    const add = { id: 'new', name: 'Kategori baru', icon: () => el('span', 'pickIcon', '+') };
    return [title('Semua kategori', null, button('zoneLink', 'Cari', ctx.search)), ...ctx.groups().flatMap(([name, items]) => { const g = el('div', 'pickTiles'); g.append(...items.map(tile)); return [el('h3', '', name), g]; }), (() => { const g = el('div', 'pickTiles'); g.append(tile(add)); return g; })()];
  }
  const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
  function calendar() {
    const now = ctx.today(), value = $('date').value, set = d => { month = d.slice(0, 7); ctx.choose('date')(d); };
    if (!month) month = (value || now).slice(0, 7);
    const [y, m] = month.split('-').map(Number), lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const head = el('div', 'zoneHead dates'), yesterday = Ledger.addDays(now, -1);
    [[now, 'Hari ini'], [yesterday, 'Kemarin']].forEach(([d, text]) => { const b = button('zoneChip' + (value === d ? ' on' : ''), text, () => set(d)); b.setAttribute('aria-pressed', value === d); head.append(b); });
    const move = n => { month = iso(y, m - 1 + n, 1).slice(0, 7); render(); }, prev = button('zoneNav', '‹', () => move(-1)), next = button('zoneNav', '›', () => move(1)); prev.setAttribute('aria-label', 'Bulan sebelumnya'); next.setAttribute('aria-label', 'Bulan berikutnya');
    head.append(el('b', '', new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('id-ID', { month: 'short', year: 'numeric', timeZone: 'UTC' })), prev, next);
    const grid = el('div', 'zoneCal'); ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].forEach(d => grid.append(el('small', '', d)));
    for (let i = 0; i < lead; i++) grid.append(el('span'));
    for (let d = 1; d <= days; d++) { const day = iso(y, m - 1, d), b = button((day === value ? 'on' : '') + (day === now ? ' now' : '') + (day > now ? ' next' : ''), String(d), () => set(day)); b.setAttribute('aria-pressed', day === value); b.setAttribute('aria-label', new Date(day + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })); grid.append(b); }
    return [head, grid];
  }

  // ---------- patungan bagi rata; bagian yang berbeda lewat layar Patungan
  const each = () => share ? Ledger.evenShare(Math.max(0, Ledger.amountOf($('amount').value) || 0), share.length) : 0;
  const friends = () => share.map(f => ({ ...f, share: each() ? each().toLocaleString('id-ID') : '', got: '' }));
  const newFriend = () => ({ name: '', paid: false, to: $('account').value, back: $('account').value });
  function dropShare(redraw) { if (!share) return; share = null; if (zone.startsWith('split')) zone = 'more'; if (redraw) ctx.sync(); }
  function splitting() {
    const total = Math.max(0, Ledger.amountOf($('amount').value) || 0), part = each(), row = (...kids) => { const r = el('div', 'zoneRow'); r.append(...kids); return r; };
    const step = (text, name, run, off) => { const b = button('zoneStep', text, run); b.setAttribute('aria-label', name); b.disabled = off; return b; };
    const back = button('zoneNav', '‹', () => open('more')); back.setAttribute('aria-label', 'Kembali');
    const out = [title('Patungan', back, button('zoneLink', 'Batalkan', () => dropShare(true))),
      row(el('span', 'grow', 'Dibagi rata'), step('−', 'Kurangi orang', () => { share.pop(); ctx.sync(); }, share.length < 2), el('b', 'zoneCount', `${share.length + 1} orang`), step('+', 'Tambah orang', () => { share.push(newFriend()); ctx.sync(); }, share.length > 18)),
      row(el('span', 'grow', 'Anda'), el('b', 'num', total ? rp(total - part * share.length) : '–'))];
    share.forEach((f, i) => {
      const pair = el('div', 'zonePair'); [[false, 'Belum'], [true, 'Sudah bayar']].forEach(([v, text]) => { const b = button(f.paid === v ? 'on' : '', text, () => { f.paid = v; ctx.sync(); }); b.setAttribute('aria-pressed', f.paid === v); pair.append(b); });
      out.push(row(el('span', '', `Teman ${i + 1}`), el('b', 'num grow', part ? rp(part) : '–'), pair));
      if (f.paid) { const a = P.acc(f.to), b = button('zoneRow', '', () => open('split:' + i)); b.append(el('span', 'grow mute', 'Masuk ke'), ...(a ? [a.icon(), el('span', '', a.name)] : []), el('span', 'mute', '›')); out.push(b); }
    });
    const other = button('zoneRow', '', () => ctx.split().open({ ...seed(), friends: friends() })); other.append(el('span', 'grow', 'Nama teman atau bagian berbeda'), el('span', 'mute', 'Atur ›'));
    return [...out, other];
  }
  const seed = () => ({ form: true, amount: Ledger.amountOf($('amount').value) || 0, date: $('date').value, vendor: $('vendor').value.trim(), note: $('note').value.trim(), category_id: $('category').value, account_id: $('account').value });

  function render() {
    if (!on) return;
    const type = ctx.type(), cat = type === 'expense' || type === 'income';
    if ((zone === 'cat' && !cat) || (zone === 'to' && type !== 'transfer') || (zone.startsWith('split') && !share)) zone = 'more';
    const same = box.dataset.zone === zone, top = box.scrollTop; box.dataset.zone = zone;
    more.classList.toggle('hide', zone !== 'more');
    const at = zone.startsWith('split:') ? Number(zone.slice(6)) : -1;
    $('zoneList').replaceChildren(...(zone === 'acc' ? accounts(type === 'transfer' ? 'Dari akun' : 'Akun', ctx.db().accounts, $('account').value, ctx.choose('account'))
      : zone === 'to' ? accounts('Transfer ke', ctx.targets(), $('to').value, ctx.choose('to')) : zone === 'cat' ? categories() : zone === 'date' ? calendar() : zone === 'split' ? splitting()
      : at >= 0 && share[at] ? accounts('Uang teman masuk ke', ctx.db().accounts, share[at].to, id => { share[at].to = share[at].back = id; open('split'); }) : []));
    box.scrollTop = same ? top : 0;
  }
  // Tanda di baris akun: pilihan mana yang sedang terbuka di bawah
  function mark() {
    const t = typing(), id = t ? document.activeElement.id : '';
    panel.classList.toggle('texting', on && TEXT.includes(id)); panel.classList.toggle('noting', on && id === 'note');
    [['accLabel', 'acc'], ['dateBox', 'date'], ['moreBtn', 'more']].forEach(([k, z]) => $(k).classList.toggle('act', on && !t && (z === zone || (z === 'more' && zone.startsWith('split')))));
  }
  function open(name) {
    if (!on) return false;
    zone = name; if (name === 'date') month = ''; own = true;
    if (typing()) document.activeElement.blur(); // papan ketik turun, isi di baliknya sudah siap
    own = false; render(); mark(); return true;
  }
  panel.addEventListener('focusin', mark);
  panel.addEventListener('focusout', ev => { if (own || !ev.target.matches('input:not([type=checkbox]):not([type=date])')) return; setTimeout(() => { if (!on) return; if (!typing() && panel.offsetParent && zone !== 'more') { zone = 'more'; render(); } mark(); }, 0); });
  // Ketukan tidak menutup papan ketik, jadi tidak ada yang bergeser sebelum ketukannya terbaca
  panel.addEventListener('mousedown', ev => { if (on && !ev.target.closest('input,select,textarea')) ev.preventDefault(); });

  // ---------- keterangan di bawah nominal
  function info() {
    if (share) { const left = share.filter(f => !f.paid).length; return `Jatah Anda ${rp(Math.max(0, (Ledger.amountOf($('amount').value) || 0) - each() * share.length))} · ${left ? (share.length === 1 ? 'teman belum bayar' : `${left} teman belum bayar`) : 'sudah dibayar teman'}`; }
    const old = ctx.editing(), type = ctx.type();
    if (!$('claim').checked || (old && (old.tags || []).includes('teman'))) return '';
    return type === 'expense' ? 'Talangan kantor, tidak dihitung pengeluaran' : type === 'income' ? 'Penggantian kantor, tidak dihitung pemasukan' : '';
  }
  function sync() {
    if (share && (ctx.type() !== 'expense' || ctx.editing())) dropShare(false);
    const note = $('note').value.trim(); $('noteText').textContent = note || 'Opsional'; $('noteText').classList.toggle('mute', !note);
    $('dateText').dataset.day = String(Number($('date').value.slice(8)) || '');
    $('splitText').textContent = share ? `${share.length + 1} orang ›` : 'Bagi dengan teman ›';
    $('moreBtn').classList.toggle('dot', !!(note || share || ($('claim').checked && !$('claimWrap').classList.contains('hide'))));
    render(); mark();
  }

  $('note').addEventListener('input', sync);
  $('moreBtn').onclick = () => open('more');
  $('noteRow').onclick = () => { panel.classList.add('noting', 'texting'); $('note').focus({ preventScroll: true }); };
  $('claim').addEventListener('change', () => { if ($('claim').checked) dropShare(false); });
  function toggleShare() { // dari tombol Patungan
    if (!on) return false;
    if (!share) { share = [newFriend()]; $('claim').checked = false; }
    open('split'); ctx.sync(); return true;
  }
  function mode() {
    const want = touch.matches && fits.matches; if (want === on) return void (on && size());
    if (on && typing() && innerWidth === wide) return; // tinggi berkurang karena papan ketik, bukan karena layar diputar
    on = want; panel.classList.toggle('deck', on); $('zone').classList.toggle('hide', !on); if (!on) share = null;
    moved.forEach(({ node, to, mark: m }) => on ? to().append(node) : m.after(node));
    if (on) { $('vendor').removeAttribute('list'); size(); panel.classList.add('counting'); } else { $('vendor').setAttribute('list', 'vendors'); panel.classList.remove('counting', 'texting', 'noting'); root.style.removeProperty('--kb'); root.style.removeProperty('--full'); }
    TEXT.forEach(id => { $(id).setAttribute('autocorrect', on ? 'off' : 'on'); $(id).enterKeyHint = 'done'; });
    render(); mark();
  }
  [touch, fits].forEach(m => m.addEventListener('change', mode));
  const reset = () => { zone = 'more'; share = null; month = ''; if (typing()) { own = true; document.activeElement.blur(); own = false; } };
  return { on: () => on, full, open, fit, sync, info, mode, reset, toggleShare, share: () => share && { ...seed(), friends: friends() } };
};
