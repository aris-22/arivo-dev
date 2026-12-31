// Ubah nama dan hapus akun atau kategori. Data yang memakainya dipindahkan, bukan dibuang.
window.Manage = function (ctx) {
  const { $ } = ctx;
  const LOCKED = { accounts: ['GoPay', 'Cash'], categories: ['Others', 'Additional Income', 'Admin Fees', 'Emergency Fund'] };
  const table = () => $('mKind').value === 'account' ? 'accounts' : 'categories';
  const current = () => ctx.db()[table()].find(r => r.id === $('mItem').value);
  const uses = id => ctx.db().transactions.filter(t => table() === 'accounts' ? t.account_id === id || t.to_account_id === id : t.category_id === id).length
    + ctx.db().bills.filter(b => (table() === 'accounts' ? b.account_id : b.category_id) === id).length;
  const say = t => $('mMsg').textContent = t;
  const label = r => table() === 'accounts' ? r.name : `${r.name} (${r.kind === 'income' ? 'masuk' : 'keluar'}${r.hidden ? ', tersembunyi' : ''})`;

  function fill(keepId) {
    const rows = [...ctx.db()[table()]].sort((a, b) => label(a).localeCompare(label(b)));
    $('mItem').replaceChildren(...rows.map(r => new Option(label(r), r.id)));
    if (rows.some(r => r.id === keepId)) $('mItem').value = keepId;
    pick();
  }
  function pick() {
    const item = current(); if (!item) return;
    const locked = LOCKED[table()].includes(item.name), others = ctx.db()[table()].filter(r => r.id !== item.id && (table() === 'accounts' || r.kind === item.kind)).sort((a, b) => a.name.localeCompare(b.name));
    $('mName').value = item.name; $('mName').disabled = $('mRename').disabled = $('mDelete').disabled = locked;
    $('mTarget').replaceChildren(...others.map(r => new Option(r.name, r.id)));
    const fallback = others.find(r => r.name === (item.kind === 'income' ? 'Additional Income' : 'Others'));
    if (table() === 'categories' && fallback) $('mTarget').value = fallback.id;
    const n = uses(item.id);
    $('mTargetWrap').classList.toggle('hide', locked || !n);
    $('mInfo').textContent = locked ? 'Dipakai oleh fitur otomatis, jadi tidak bisa diubah.' : n ? `Dipakai ${n} catatan.` : 'Belum dipakai.';
    $('mDelete').textContent = 'Hapus';
    $('mHide').classList.toggle('hide', table() !== 'categories' || locked);
    $('mHide').textContent = item.hidden ? 'Tampilkan lagi' : 'Sembunyikan dari pilihan';
  }
  async function run(fn) {
    try { await fn(); ctx.changed(); } catch (e) { say('Gagal: ' + e.message); }
  }
  const face = (id, text) => { const x = table() === 'accounts' ? ctx.pilih.acc(id) : ctx.pilih.cat(id); return x && { ...x, name: text }; };
  ctx.pilih.attach($('mItem'), { title: 'Pilih yang dikelola', search: 'Cari nama', field: true, item: face });
  ctx.pilih.attach($('mTarget'), { title: 'Pindahkan catatan ke', search: 'Cari nama', field: true, item: face });
  $('manageBtn').onclick = () => { $('manageBox').classList.toggle('hide'); say(''); fill(); };
  $('mKind').onchange = () => { say(''); fill(); };
  $('mItem').onchange = () => { say(''); pick(); };
  $('mRename').onclick = () => run(async () => {
    const item = current(), name = $('mName').value.trim(), kind = table();
    if (!name) return say('Isi nama baru.');
    if (ctx.db()[kind].some(r => r.id !== item.id && r.name.toLowerCase() === name.toLowerCase() && r.kind === item.kind)) return say('Nama itu sudah ada.');
    await ctx.store().rename(kind, item.id, name);
    fill(item.id); say('Nama diubah.');
  });
  $('mHide').onclick = () => run(async () => {
    const item = current(), hidden = !item.hidden;
    await ctx.store().saveRow('categories', { ...item, hidden });
    fill(item.id); say(hidden ? 'Disembunyikan. Datanya tetap ada.' : 'Ditampilkan lagi.');
  });
  $('mDelete').onclick = () => run(async () => {
    const item = current(), kind = table(), n = uses(item.id), to = $('mTarget').value;
    if (ctx.db()[kind].length < 2 || (n && !to)) return say('Tidak ada tujuan untuk memindahkan catatan.');
    if ($('mDelete').textContent === 'Hapus') {
      const lost = kind === 'accounts' ? ctx.db().transactions.filter(t => t.type === 'transfer' && [t.account_id, t.to_account_id].includes(item.id) && [t.account_id, t.to_account_id].includes(to)).length : 0;
      $('mDelete').textContent = 'Yakin hapus?';
      return say(n ? `${n} catatan akan dipindahkan ke ${$('mTarget').selectedOptions[0].text}.${lost ? ` ${lost} transfer antara keduanya ikut terhapus.` : ''}` : 'Ketuk sekali lagi untuk menghapus.');
    }
    await ctx.store().drop(kind, item.id, n ? to : null);
    fill(); say(`${item.name} dihapus.`);
  });
  $('mTarget').onchange = () => { $('mDelete').textContent = 'Hapus'; say(''); };
};
