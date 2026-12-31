// Pemilih bersama: kotak pilihan cepat ditambah daftar lengkap dengan pencarian. Dipakai semua isian kategori.
// <select> aslinya tetap menyimpan nilai (disembunyikan), jadi kode yang membaca atau mengisinya tidak berubah.
window.Pilih = function (ctx) {
  const { $, el } = ctx;
  const touch = matchMedia('(pointer:coarse)');
  const icon = (name, grp) => el('span', 'pickIcon', Charts.icon(name, grp));
  const catItem = c => ({ id: c.id, name: c.name, group: c.grp, icon: () => icon(c.name, c.grp) });
  const accItem = a => ({ id: a.id, name: a.name, group: '', icon: () => Brand.badge(a.name, true) });
  // Urutan tersering menurut catatan; score(t) memberi bobot, 0 berarti tidak dihitung. boost(x) mendahulukan pilihan yang belum pernah dipakai.
  function often(items, score, boost) {
    const n = new Map(); ctx.db().transactions.forEach(t => { if (t.category_id) n.set(t.category_id, (n.get(t.category_id) || 0) + (score ? score(t) : 1)); });
    return items.map(x => ({ ...x, used: n.has(x.id) && n.get(x.id) > 0, rank: (n.get(x.id) || 0) + (boost ? boost(x) : 0) })).sort((a, b) => b.rank - a.rank);
  }

  // ---------- daftar lengkap
  let now = null; // {title, groups: [[judul, items]], value, extra, pick}
  function open(opts) {
    now = opts; $('pickSearch').value = ''; $('pickTitle').textContent = opts.title;
    const many = new Set(opts.groups.flatMap(g => g[1].map(x => x.id))).size > 8;
    $('pickSearch').classList.toggle('hide', !many); $('pickSearch').placeholder = opts.search || 'Cari kategori';
    render(); $('pickSheet').classList.remove('hide'); $('pickList').scrollTop = 0;
    if (many && !touch.matches) $('pickSearch').focus();
  }
  const close = () => $('pickSheet').classList.add('hide');
  function render() {
    const q = $('pickSearch').value.trim().toLowerCase(), seen = new Set(), parts = [];
    const row = x => {
      const b = el('button', 'optRow' + (x.id === now.value ? ' on' : '')), pick = now.pick; b.type = 'button'; b.setAttribute('aria-pressed', x.id === now.value);
      const i = x.icon(); i.setAttribute('aria-hidden', 'true'); b.append(i, el('span', '', x.name)); b.onclick = () => { close(); pick(x.id); }; return b;
    };
    now.groups.forEach(([title, items]) => {
      const list = items.filter(x => !q || (!seen.has(x.id) && (x.name.toLowerCase().includes(q) || String(x.group).toLowerCase().includes(q))));
      list.forEach(x => seen.add(x.id));
      if (list.length) parts.push(...(title ? [el('h3', '', title)] : []), ...list.map(row));
    });
    if (!parts.length) parts.push(el('p', 'mute', 'Tidak ada pilihan dengan nama itu.'));
    if (now.extra) parts.push(row(now.extra));
    $('pickList').replaceChildren(...parts);
  }
  $('pickSearch').oninput = render;
  $('pickClose').onclick = close;
  $('pickSheet').onclick = ev => { if (ev.target === $('pickSheet')) close(); };
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('pickSheet').classList.contains('hide')) { ev.stopImmediatePropagation(); close(); } }, true);

  // ---------- kotak pilihan cepat
  function tiles(box, list, value, n, choose, more) {
    const show = list.slice(0, n), cur = list.find(x => x.id === value);
    if (cur && !show.includes(cur)) show[n - 1] = cur;
    const make = (name, i, on, run) => {
      const b = el('button', 'pickTile' + (on ? ' on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', on); b.title = name;
      i.setAttribute('aria-hidden', 'true'); b.append(i, el('span', '', name)); b.onclick = run; return b;
    };
    const at = box.contains(document.activeElement) ? [...box.children].indexOf(document.activeElement) : -1;
    box.replaceChildren(...show.map(x => make(x.name, x.icon(), x.id === value, () => choose(x.id))), ...(list.length > show.length ? [make('Semua', el('span', 'pickIcon', '⋯'), false, more)] : []));
    if (at >= 0 && box.children[at]) box.children[at].focus({ preventScroll: true });
  }
  const byGroup = (items, top) => {
    const m = new Map(); items.forEach(x => { if (!m.has(x.group)) m.set(x.group, []); m.get(x.group).push(x); });
    return [...(top && top.length ? [['Sering dipakai', top]] : []), ...m];
  };

  const via = {}; // via[id select]: cara lain membuka daftarnya, mengembalikan true bila dipakai
  // ---------- memasang pemilih pada sebuah <select>
  // opts: none: opsi kosong ikut ditampilkan (misalnya "Semua akun"),
  // title, item(value, text), top(items) urutan tersering, field: satu baris saja, n: jumlah kotak, freq: tampilkan "Sering dipakai"
  function attach(sel, opts) {
    const label = sel.closest('label'), box = el('div', opts.field ? 'pickOne' : 'pickTiles');
    let host = label;
    if (label) { // tombol di dalam <label> membingungkan pembaca layar, jadi diganti kotak biasa
      host = el('div', 'fieldBox ' + label.className); if (label.id) { host.id = label.id; label.removeAttribute('id'); }
      const name = el('span', 'boxName', label.textContent && [...label.childNodes].filter(x => x.nodeType === 3).map(x => x.textContent).join('').trim());
      label.replaceWith(host); host.append(name, sel, box);
    } else { host = el('div', 'fieldBox bare'); host.append(sel, box); }
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', sel.getAttribute('aria-label') || (host.querySelector('.boxName') || {}).textContent || opts.title);
    sel.classList.add('off'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
    const native = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    Object.defineProperty(sel, 'value', { configurable: true, get() { return native.get.call(sel); }, set(v) { native.set.call(sel, v); draw(); } });
    const choose = id => { sel.value = id; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); draw(); };
    function draw() {
      const items = [...sel.options].filter(o => o.value || opts.none).map(o => o.value ? opts.item(o.value, o.text) : { id: '', name: o.text, group: '', icon: () => el('span', 'pickIcon', '⋯') }).filter(Boolean), value = native.get.call(sel);
      const top = opts.top ? opts.top(items) : items;
      const more = () => open({ title: opts.title, search: opts.search, value, pick: choose, groups: byGroup(items, opts.freq ? top.filter(x => x.used).slice(0, 8) : null) });
      if (!opts.field) return tiles(box, top, value, opts.n || 4, choose, more);
      const cur = items.find(x => x.id === value), b = el('button', 'pickField'); b.type = 'button'; b.setAttribute('aria-haspopup', 'dialog');
      if (cur) b.append(cur.icon()); b.append(el('span', '', cur ? cur.name : 'Pilih')); b.onclick = () => { if (!(via[sel.id] && via[sel.id]())) more(); };
      const had = box.contains(document.activeElement); box.replaceChildren(b); if (had) b.focus({ preventScroll: true });
    }
    new MutationObserver(draw).observe(sel, { childList: true, subtree: true });
    draw(); return host;
  }
  const cat = id => { const c = ctx.db().categories.find(x => x.id === id); return c && catItem(c); };
  const acc = id => { const a = ctx.db().accounts.find(x => x.id === id); return a && accItem(a); };
  const account = (sel, title, none) => attach(sel, { title, search: 'Cari akun', field: true, none, item: acc }); // pilihan akun berlogo
  return { via, account, open, tiles, attach, often, catItem, accItem, icon, cat, acc, touch };
};
