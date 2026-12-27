// Cek saldo mingguan: isi saldo sebenarnya, selisihnya dicatat sebagai penyesuaian.
window.Check = function (ctx) {
  const { $, el, rp } = ctx, KEY = 'bukukas-cek';
  // { d: tanggal terakhir dicek, n: tanggal pengingat berikutnya }. Perangkat yang belum pernah menyinkronkan memakai catatan lamanya.
  const state = () => {
    const c = (ctx.db().settings || {}).cek;
    if (c) return { d: c.d || '', n: c.n || '' };
    let d = ''; try { d = localStorage.getItem(KEY) || ''; } catch (e) {}
    return { d, n: d ? Ledger.addDays(d, 7) : '' };
  };
  const next = () => Ledger.addDays(ctx.today(), 7);
  const parse = text => { const s = text.trim(), neg = s.startsWith('-'), n = Ledger.parseAmount(neg ? s.slice(1) : s); return n === null ? null : neg ? -n : n; };
  let fields = [];
  // Akun yang bersaldo atau dipakai 60 hari terakhir
  function active() {
    const db = ctx.db(), bal = Ledger.balances(db.accounts, db.transactions), from = Ledger.addDays(ctx.today(), -60);
    const used = new Set(db.transactions.filter(t => t.date >= from).flatMap(t => [t.account_id, t.to_account_id]));
    return db.accounts.filter(a => bal[a.id] || used.has(a.id)).map(a => ({ a, now: bal[a.id] })).sort((x, y) => y.now - x.now);
  }
  function due() {
    const db = ctx.db(), first = db.transactions.some(t => !t.demo && t.date <= Ledger.addDays(ctx.today(), -7));
    return first && state().n <= ctx.today();
  }
  const dayText = d => new Date(d + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long' });
  function draw() {
    $('checkMsg').textContent = ''; $('checkSave').textContent = 'Simpan'; $('checkSave').disabled = false;
    const d = state().d;
    $('checkLast').textContent = d ? 'Terakhir dicek ' + dayText(d) + '.' : 'Belum pernah dicek.';
    $('checkSkip').classList.toggle('hide', !due());
    fields = active().map(({ a, now }) => {
      const card = el('div', 'card checkRow'), head = el('div', 'line'), who = el('div', 'who'), input = el('input'), diff = el('div', 'mute', 'Kosongkan kalau tidak dicek.');
      who.append(Brand.badge(a.name, true), el('span', '', a.name)); head.append(who, el('span', 'num', rp(now)));
      input.inputMode = 'numeric'; input.autocomplete = 'off'; input.placeholder = 'Saldo sebenarnya'; input.setAttribute('aria-label', 'Saldo sebenarnya ' + a.name);
      input.oninput = () => {
        const v = parse(input.value), d = v - now;
        diff.className = !input.value.trim() ? 'mute' : v === null || d ? 'out' : 'in';
        diff.textContent = !input.value.trim() ? 'Kosongkan kalau tidak dicek.' : v === null ? 'Angka tidak valid.' : !d ? '✓ Cocok' : d < 0 ? `Kurang ${rp(-d)}. Mungkin ada pengeluaran yang belum dicatat.` : `Lebih ${rp(d)}. Mungkin ada pemasukan yang belum dicatat.`;
      };
      const lost = el('label', 'check hide'), box = el('input'); box.type = 'checkbox';
      lost.append(box, ' Catat selisihnya sebagai pengeluaran "Tidak tercatat"');
      input.addEventListener('input', () => { const v = parse(input.value); lost.classList.toggle('hide', !(input.value.trim() && v !== null && v < now)); });
      card.append(head, input, diff, lost); return { a, now, input, card, box };
    });
    $('checkList').replaceChildren(...fields.map(f => f.card));
  }
  const open = on => { $('checkSheet').classList.toggle('hide', !on); if (on) draw(); };
  $('checkSave').onclick = async () => {
    const filled = fields.filter(f => f.input.value.trim());
    if (!filled.length) return void ($('checkMsg').textContent = 'Isi saldo minimal satu akun.');
    if (filled.some(f => parse(f.input.value) === null)) return void ($('checkMsg').textContent = 'Masih ada angka yang tidak valid.');
    // Saldo bisa berubah oleh sinkron selama layar ini terbuka
    const bal = Ledger.balances(ctx.db().accounts, ctx.db().transactions);
    const rows = filled.map(f => ({ id: crypto.randomUUID(), date: ctx.today(), type: 'adjust', account_id: f.a.id, to_account_id: null, category_id: null, vendor: '', note: 'Cek saldo mingguan', amount: parse(f.input.value) - bal[f.a.id], lost: f.box.checked })).filter(t => t.amount);
    $('checkSave').disabled = true;
    try {
      // Yang dicentang dan memang berkurang menjadi pengeluaran, supaya muncul di laporan
      for (const t of rows) {
        if (t.lost && t.amount < 0) {
          const found = ctx.db().categories.find(c => c.kind === 'expense' && c.name === 'Tidak tercatat');
          Object.assign(t, { type: 'expense', amount: -t.amount, vendor: 'Tidak tercatat', category_id: found ? found.id : await ctx.store().addCategory({ name: 'Tidak tercatat', kind: 'expense', grp: 'Others', sort: 999 }) });
        }
        delete t.lost;
      }
      if (rows.length) await ctx.store().saveMany(rows);
      const before = state(); await ctx.store().saveCheck({ d: ctx.today(), n: next() });
      open(false); ctx.refresh();
      ctx.toast(rows.length ? `${rows.length} saldo disesuaikan` : 'Semua saldo cocok', rows.length ? async () => { await ctx.store().removeMany(rows.map(t => t.id)); await ctx.store().saveCheck(before); } : null);
    } catch (e) { $('checkMsg').textContent = 'Gagal menyimpan: ' + e.message; $('checkSave').disabled = false; }
  };
  // Lewati: pengingat diam 7 hari, tanggal terakhir dicek tidak berubah
  $('checkSkip').onclick = async () => {
    const before = state();
    try { await ctx.store().saveCheck({ d: before.d, n: next() }); open(false); ctx.refresh(); ctx.toast(`Dilewati. Pengingat muncul lagi ${dayText(next())}.`, () => ctx.store().saveCheck(before)); }
    catch (e) { $('checkMsg').textContent = 'Gagal menyimpan: ' + e.message; }
  };
  $('checkBtn').onclick = () => open(true);
  $('checkClose').onclick = () => open(false);
  $('checkSheet').onclick = ev => { if (ev.target === $('checkSheet')) open(false); };
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') open(false); });
  return { due, open };
};
