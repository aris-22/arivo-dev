// Talangan kantor: biaya yang akan diganti. Saldo tetap berkurang/bertambah, tetapi tidak dihitung pengeluaran/pemasukan.
window.Claims = function (ctx) {
  const { $, el, rp, today, dmy } = ctx;
  const nameOf = (list, id) => (list.find(x => x.id === id) || {}).name || '';
  const sum = list => list.reduce((a, t) => a + t.amount, 0);
  const oldIncome = () => ctx.db().transactions.filter(t => t.type === 'income' && !(t.tags || []).includes('ganti') && /reimb/i.test(`${t.vendor} ${t.note}`)).sort((a, b) => b.date.localeCompare(a.date));
  let picked = new Set(), oldPicked = new Set(), typed = false;

  function row(t, set) {
    const db = ctx.db(), line = el('label', 'check claimRow'), box = el('input'), text = el('span');
    box.type = 'checkbox'; box.checked = set.has(t.id);
    box.onchange = () => { box.checked ? set.add(t.id) : set.delete(t.id); totals(); };
    text.append(el('div', '', t.vendor || nameOf(db.categories, t.category_id)), el('div', 'mute', [dmy(t.date), nameOf(db.accounts, t.account_id), t.note].filter(Boolean).join(' · ')));
    line.append(box, text, el('span', 'num', rp(t.amount))); return line;
  }
  function totals() {
    const chosen = Ledger.pendingClaims(ctx.db().transactions).filter(t => picked.has(t.id));
    if (!typed) $('claimAmount').value = chosen.length ? sum(chosen).toLocaleString('id-ID') : '';
    $('claimSum').textContent = `${chosen.length} dipilih · ${rp(sum(chosen))}`;
    $('claimOldGo').textContent = `Tandai sebagai penggantian (${oldPicked.size})`; $('claimOldGo').disabled = !oldPicked.size;
  }
  function draw() {
    const db = ctx.db(), list = Ledger.pendingClaims(db.transactions).sort((a, b) => a.date.localeCompare(b.date)), old = oldIncome();
    $('claimMsg').textContent = '';
    $('claimTotal').textContent = list.length ? `${list.length} transaksi · ${rp(sum(list))}` : 'Tidak ada yang menunggu diganti.';
    $('claimList').replaceChildren(...list.map(t => row(t, picked)));
    $('claimForm').classList.toggle('hide', !list.length);
    $('claimOld').classList.toggle('hide', !old.length);
    $('claimOldList').replaceChildren(...old.map(t => row(t, oldPicked)));
    totals();
  }
  function open(on) {
    $('claimSheet').classList.toggle('hide', !on);
    if (!on) return;
    const db = ctx.db();
    picked = new Set(Ledger.pendingClaims(db.transactions).map(t => t.id)); oldPicked = new Set(oldIncome().map(t => t.id)); typed = false;
    const keep = $('claimAccount').value;
    $('claimAccount').replaceChildren(...db.accounts.map(a => new Option(a.name, a.id)));
    $('claimAccount').value = db.accounts.some(a => a.id === keep) ? keep : (db.accounts.find(a => a.name === 'BTN') || db.accounts[0]).id;
    $('claimDate').value = today();
    draw();
  }
  // Baris kecil di beranda selama ada yang belum diganti
  function renderBanner() {
    const list = Ledger.pendingClaims(ctx.db().transactions);
    $('claimBanner').classList.toggle('hide', !list.length);
    $('claimBanner').textContent = `🧾 Menunggu diganti kantor: ${rp(sum(list))} · ${list.length} transaksi`;
  }

  $('claimGo').onclick = async () => {
    const db = ctx.db(), chosen = Ledger.pendingClaims(db.transactions).filter(t => picked.has(t.id)), amount = Ledger.parseAmount($('claimAmount').value.trim());
    if (!chosen.length) return void ($('claimMsg').textContent = 'Pilih minimal satu transaksi.');
    if (!amount) return void ($('claimMsg').textContent = 'Jumlah diterima tidak valid.');
    if (!$('claimDate').value) return void ($('claimMsg').textContent = 'Isi tanggal diterima.');
    $('claimGo').disabled = true;
    try {
      const income = db.categories.filter(c => c.kind === 'income'), cat = income.find(c => c.name === 'Incoming Transfer') || income[0];
      const id = crypto.randomUUID();
      await ctx.store().save({ id, date: $('claimDate').value, type: 'income', account_id: $('claimAccount').value, to_account_id: null, category_id: cat.id, vendor: 'Penggantian kantor', note: `${chosen.length} talangan`, amount, tags: ['ganti'] });
      for (const t of chosen) await ctx.store().save({ ...t, tags: ['talangan', 'cair:' + id] });
      open(false); ctx.refresh();
      // Menghapus penggantiannya saja sudah cukup: talangannya kembali menunggu
      ctx.toast(`Penggantian ${rp(amount)} tercatat`, () => ctx.store().remove(id));
    } catch (e) { $('claimMsg').textContent = 'Gagal menyimpan: ' + e.message; }
    finally { $('claimGo').disabled = false; }
  };
  $('claimOldGo').onclick = async () => {
    const chosen = oldIncome().filter(t => oldPicked.has(t.id));
    for (const t of chosen) await ctx.store().save({ ...t, tags: (t.tags || []).concat('ganti') });
    ctx.refresh(); draw();
    ctx.toast(`${chosen.length} pemasukan lama ditandai penggantian`, async () => { for (const t of chosen) await ctx.store().save(t); });
  };
  $('claimCsv').onclick = () => {
    const db = ctx.db(), list = Ledger.pendingClaims(db.transactions).filter(t => picked.has(t.id)).sort((a, b) => a.date.localeCompare(b.date));
    if (!list.length) return void ($('claimMsg').textContent = 'Pilih minimal satu transaksi.');
    // Awalan petik mencegah teks dibaca sebagai rumus di spreadsheet
    const safe = v => { let s = String(v === null || v === undefined ? '' : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = list.map(t => [t.date, t.vendor, nameOf(db.categories, t.category_id), t.note, nameOf(db.accounts, t.account_id), t.amount].map(safe).join(','));
    const a = el('a'); a.href = URL.createObjectURL(new Blob(['\ufeffTanggal,Deskripsi,Kategori,Catatan,Dibayar dari,Nominal\r\n' + lines.join('\r\n') + `\r\nTotal,,,,,${sum(list)}`], { type: 'text/csv' }));
    a.download = `talangan-${today()}.csv`; document.body.append(a); a.click(); a.remove();
  };
  $('claimAmount').addEventListener('input', () => { typed = !!$('claimAmount').value.trim(); });
  $('claimBtn').onclick = () => open(true);
  $('claimBanner').onclick = () => open(true);
  $('claimClose').onclick = () => open(false);
  $('claimSheet').onclick = ev => { if (ev.target === $('claimSheet')) open(false); };
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') open(false); });
  // Tandai banyak talangan sekaligus sebagai sudah diganti kantor, setelah konfirmasi
  async function markPaid(list) {
    const db = ctx.db(), pending = new Set(Ledger.pendingClaims(db.transactions).map(t => t.id)), chosen = list.filter(t => pending.has(t.id));
    if (!chosen.length) return;
    const amount = sum(chosen), acc = db.accounts.find(a => a.name === 'BTN') || db.accounts[0];
    if (!window.confirm(`Tandai ${chosen.length} talangan (${rp(amount)}) sudah dibayar kantor?\n\nPenggantian ${rp(amount)} akan dicatat masuk ke ${acc.name} hari ini.`)) return;
    const income = db.categories.filter(c => c.kind === 'income'), cat = income.find(c => c.name === 'Incoming Transfer') || income[0];
    const id = crypto.randomUUID();
    await ctx.store().save({ id, date: today(), type: 'income', account_id: acc.id, to_account_id: null, category_id: cat.id, vendor: 'Penggantian kantor', note: `${chosen.length} talangan`, amount, tags: ['ganti'] });
    for (const t of chosen) await ctx.store().save({ ...t, tags: ['talangan', 'cair:' + id] });
    ctx.refresh();
    ctx.toast(`Penggantian ${rp(amount)} tercatat`, () => ctx.store().remove(id));
  }
  return { renderBanner, markPaid };
};
