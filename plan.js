// Anggaran, target tabungan, catat dari teks, pengingat, pencarian, dan data uji.
window.Plan = function (ctx) {
  const { $, el, rp } = ctx;
  const db = () => ctx.db();
  const cat = id => db().categories.find(c => c.id === id) || {};
  const dmy = d => new Date(d + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  const button = (cls, text, onclick) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; };
  const twoTap = (label, run) => { const b = button('mini', label, () => { if (b.textContent === label) return void (b.textContent = 'Yakin?'); run(); }); return b; };
  const amountOf = id => Ledger.parseAmount($(id).value.trim() || '0');
  const bar = (ratio, cls) => { const t = el('div', 'track'), i = el('i'); i.style.width = Math.min(Math.max(ratio, 0), 1) * 100 + '%'; i.style.background = cls; t.append(i); return t; };

  // ---------- anggaran
  const periodTx = date => { const p = Ledger.periodOf(date, ctx.cut()); return Ledger.summaryTxs(db()).filter(t => t.type === 'expense' && Ledger.periodOf(t.date, ctx.cut()) === p); };
  const matches = (b, t) => b.scope === 'total' || (b.scope === 'bucket' ? Ledger.bucketOf(cat(t.category_id)) === b.name : (b.scope === 'group' ? cat(t.category_id).grp === b.name : cat(t.category_id).name === b.name));
  const isSaving = b => b.scope === 'bucket' && b.name === 'Tabungan';
  const used = (b, date, skip) => periodTx(date).filter(t => t.id !== skip && matches(b, t)).reduce((x, t) => x + t.amount, 0)
    // Setoran ke target juga terhitung menabung
    + (isSaving(b) ? Ledger.summaryTxs(db()).filter(t => t.type === 'save' && Ledger.periodOf(t.date, ctx.cut()) === Ledger.periodOf(date, ctx.cut())).reduce((x, t) => x + t.amount, 0) : 0);
  const label = b => b.scope === 'total' ? 'Total pengeluaran' : b.name;
  const status = r => r > 1 ? ['⛔ Lewat anggaran', 'var(--bad)'] : r >= .8 ? ['⚠️ Hampir habis', '#eda100'] : ['✅ Aman', 'var(--acc)'];

  // Berapa pemasukan yang sudah diberi pos, dan pembagian pemakaiannya
  function renderAllocation(now) {
    const m = Ledger.periodOf(now, ctx.cut()), of = month => Ledger.summaryTxs(db()).filter(t => Ledger.periodOf(t.date, ctx.cut()) === month);
    const incomeOf = month => of(month).filter(t => t.type === 'income').reduce((x, t) => x + t.amount, 0);
    const current = incomeOf(m), income = current || incomeOf(Ledger.shiftMonth(m, -1));
    const sum = scope => db().budgets.filter(b => b.scope === scope).reduce((x, b) => x + b.amount, 0);
    const given = sum('bucket') || sum('total') || sum('group') || sum('category'), left = income - given;
    const names = ['Kebutuhan', 'Keinginan', 'Tabungan'], colors = ['var(--c1)', 'var(--c2)', 'var(--c3)'], use = [0, 0, 0];
    of(m).forEach(t => {
      if (t.type === 'expense') use[names.indexOf(Ledger.bucketOf(cat(t.category_id)))] += t.amount;
      if (t.type === 'save') use[2] += t.amount;
    });
    use[2] = Math.max(0, use[2]);
    const strip = values => {
      const bar = el('div', 'alloc'), total = Math.max(income, values.reduce((x, v) => x + Math.max(v, 0), 0)) || 1;
      values.forEach((v, i) => { const s = el('i'); s.style.width = Math.max(v, 0) / total * 100 + '%'; s.style.background = colors[i]; bar.append(s); }); return bar;
    };
    const legend = el('div', 'trio');
    names.forEach((n, i) => {
      const c = el('div'), dot = el('span', 'dot'), title = el('div', 'mute'); dot.style.background = colors[i]; title.append(dot, n);
      c.append(title, el('div', 'num', rp(use[i])), el('div', 'mute', income ? `${Math.round(use[i] / income * 100)}% dari ${[50, 30, 20][i]}%` : '')); legend.append(c);
    });
    $('allocation').replaceChildren(el('div', 'mute', left < 0 ? '⚠️ Anggaran melebihi pemasukan' : 'Belum dialokasikan'), el('div', 'hero' + (left < 0 ? ' out' : ''), rp(Math.abs(left))),
      el('div', 'mute', `Pemasukan ${rp(income)}${current || !income ? '' : ' (periode lalu)'} · dialokasikan ${rp(given)}`),
      el('div', 'mute', 'Target 50/30/20'), strip([income * .5, income * .3, income * .2]), el('div', 'mute', 'Pemakaian periode ini'), strip(use), legend);
  }
  function renderBudgets() {
    const now = ctx.today(), { start, end } = Ledger.periodRange(Ledger.periodOf(now, ctx.cut()), ctx.cut());
    const left = Ledger.daysBetween(now, end) + 1, elapsed = Ledger.daysBetween(start, now) + 1;
    const order = { total: 0, bucket: 1, group: 2, category: 3 };
    const rows = [...db().budgets].sort((a, b) => order[a.scope] - order[b.scope] || b.amount - a.amount);
    $('budgetRange').textContent = `Periode ${dmy(start)} – ${dmy(end)}`;
    renderAllocation(now);
    $('budgetList').replaceChildren(...(rows.length ? rows.map(b => {
      const u = used(b, now), r = u / b.amount, [text, color] = isSaving(b) ? (r >= 1 ? ['✅ Target tercapai', 'var(--acc)'] : ['🎯 Belum tercapai', 'var(--c3)']) : status(r), card = el('div', 'card budget' + (b.scope === 'total' ? ' total' : ''));
      const head = el('div', 'line'); head.append(el('div', '', `${b.scope === 'total' ? '💰' : b.scope === 'bucket' ? { Kebutuhan: '🏠', Keinginan: '🎈', Tabungan: '🎯' }[b.name] : Charts.icon(b.name, b.name)} ${label(b)}`), el('div', 'num', `${Math.round(r * 100)}%`));
      card.append(head, el('div', b.scope === 'total' ? 'hero' : 'big', rp(isSaving(b) ? u : b.amount - u)), el('div', 'mute', isSaving(b) ? `sudah ditabung dari target ${rp(b.amount)}` : `${b.amount >= u ? 'sisa' : 'lewat'} · terpakai ${rp(u)} dari ${rp(b.amount)}`), bar(r, color));
      const foot = el('div', 'line'); foot.append(el('div', 'mute', text + (!isSaving(b) && b.amount > u ? ` · ${rp(Math.floor((b.amount - u) / left / 1000) * 1000)}/hari` : '')),
        twoTap('Hapus', async () => { await ctx.store().removeRow('budgets', b.id); renderBudgets(); hint(); }));
      card.append(foot);
      if (b.scope === 'total' && u) card.append(el('div', 'mute', `Rata-rata ${rp(Math.round(u / elapsed))}/hari · perkiraan akhir periode ${rp(Math.round((u + u / elapsed * (left - 1)) / 1000) * 1000)}`));
      return card;
    }) : [el('p', 'mute', 'Belum ada anggaran. Mulai dari total per periode, lalu tambah per kategori kalau perlu.')]));
  }
  function fillScopes() {
    const groups = [...new Set(db().categories.filter(c => c.kind === 'expense' && !c.hidden).map(c => c.grp))];
    const group = (name, rows) => { const g = document.createElement('optgroup'); g.label = name; g.append(...rows); return g; };
    $('budgetScope').replaceChildren(new Option('Total pengeluaran', 'total:'), group('Per kelompok', groups.map(g => new Option(g, 'group:' + g))),
      group('Per kategori', db().categories.filter(c => c.kind === 'expense' && !c.hidden).map(c => c.name).sort().map(n => new Option(n, 'category:' + n))));
  }
  $('budgetForm').onsubmit = async ev => {
    ev.preventDefault();
    const [scope, ...rest] = $('budgetScope').value.split(':'), name = rest.join(':'), amount = amountOf('budgetAmount');
    if (!amount) return void ($('budgetMsg').textContent = 'Nominal tidak valid. Contoh: 500000 atau 500.000');
    const old = db().budgets.find(b => b.scope === scope && b.name === name);
    try { await ctx.store().saveRow('budgets', { ...(old ? { id: old.id } : {}), scope, name, amount }); $('budgetForm').reset(); $('budgetMsg').textContent = ''; renderBudgets(); hint(); }
    catch (e) { $('budgetMsg').textContent = 'Gagal menyimpan: ' + e.message; }
  };

  // Sisa jatah saat mencatat pengeluaran
  function hint() {
    const box = $('budgetHint'); box.replaceChildren();
    const type = ctx.type(), amount = Ledger.parseAmount($('amount').value.trim()) || 0, from = $('account').value;
    // Belanja atau transfer keluar dari akun dana darurat: ingatkan, tidak menghalangi
    if (type === 'expense' || type === 'transfer') db().goals.filter(g => g.account_id === from).forEach(g => {
      const old = db().transactions.find(t => t.id === ctx.editingId()), back = old && old.account_id === from && old.type !== 'income' ? old.amount : 0;
      box.append(el('div', 'near', `🛟 Ini memakai ${g.name}${amount ? `. Sisa ${rp(savedOf(g) + back - amount)} setelah ini` : ` (${rp(savedOf(g))})`}`));
    });
    if (type !== 'expense' || $('claim').checked) return;
    const c = cat($('category').value), date = $('date').value || ctx.today(), typed = Ledger.parseAmount($('amount').value.trim()) || 0;
    const list = db().budgets.filter(b => !isSaving(b) && (b.scope === 'total' || (b.scope === 'bucket' ? !!c.name && Ledger.bucketOf(c) === b.name : b.scope === 'group' ? b.name === c.grp : b.name === c.name)));
    list.forEach(b => {
      const left = b.amount - used(b, date, ctx.editingId()) - typed;
      box.append(el('div', left < 0 ? 'out' : left < b.amount * .2 ? 'near' : 'mute', left < 0 ? `⛔ ${label(b)}: lewat ${rp(-left)}` : `${left < b.amount * .2 ? '⚠️' : '🎯'} ${label(b)}: sisa ${rp(left)}${typed ? ' setelah ini' : ''}`));
    });
  }

  // ---------- target tabungan
  const savedOf = g => Ledger.goalSaved(g, db().accounts, db().transactions);
  const linked = g => db().accounts.find(a => a.id === g.account_id);
  function fillGoalAccounts(id) {
    $('goalAccount').replaceChildren(new Option('Tidak, catat setoran sendiri', ''), ...db().accounts.map(a => new Option(a.name, a.id)));
    $('goalAccount').value = id || ''; $('goalOpeningWrap').classList.toggle('hide', !!$('goalAccount').value);
  }
  $('goalAccount').onchange = () => $('goalOpeningWrap').classList.toggle('hide', !!$('goalAccount').value);
  let editGoal = null;
  function resetGoal() { editGoal = null; $('goalForm').reset(); fillGoalAccounts(''); $('goalTitle').textContent = 'Add Goal'; $('goalCancel').classList.add('hide'); $('goalMsg').textContent = ''; }
  function renderGoals() {
    fillGoalAccounts($('goalAccount').value);
    $('goalList').replaceChildren(...(db().goals.length ? db().goals.map(g => {
      const have = savedOf(g), card = el('div', 'card budget'), head = el('div', 'line');
      head.append(el('div', '', `🎯 ${g.name}`), el('div', 'num', g.target ? `${Math.round(have / g.target * 100)}%` : ''));
      card.append(head, el('div', 'big', rp(have)), el('div', 'mute', g.target ? `dari ${rp(g.target)} · kurang ${rp(Math.max(0, g.target - have))}` : 'Target belum diisi. Ketuk Ubah.'));
      if (g.target) card.append(bar(have / g.target, 'var(--acc)'));
      if (g.deadline && g.target > have) {
        const months = Math.max(1, Math.ceil(Ledger.daysBetween(ctx.today(), g.deadline) / 30.4));
        card.append(el('div', 'mute', `Tenggat ${dmy(g.deadline)} · perlu ${rp(Math.ceil((g.target - have) / months / 1000) * 1000)} per bulan`));
      }
      const acc = linked(g);
      if (acc) card.append(el('div', 'mute', `Mengikuti saldo ${acc.name}. Transfer ke akun ini untuk menambah.`));
      const foot = el('div', 'actions');
      if (!acc) foot.append(button('mini', 'Setor / tarik', () => ctx.startSave(g.id)));
      foot.append(button('mini', 'Ubah', () => {
        resetGoal(); editGoal = g; $('goalName').value = g.name; $('goalTarget').value = g.target ? g.target.toLocaleString('id-ID') : ''; $('goalOpening').value = g.opening ? g.opening.toLocaleString('id-ID') : ''; $('goalDeadline').value = g.deadline || ''; fillGoalAccounts(g.account_id);
        $('goalTitle').textContent = 'Edit Goal'; $('goalCancel').classList.remove('hide'); $('goalTitle').scrollIntoView();
      }), twoTap('Hapus', async () => { await ctx.store().removeRow('goals', g.id); renderGoals(); ctx.refresh(); }));
      card.append(foot); return card;
    }) : [el('p', 'mute', 'Belum ada target tabungan.')]));
    const sel = $('goal').value; $('goal').replaceChildren(...db().goals.filter(g => !linked(g)).map(g => new Option(g.name, g.id))); if (sel) $('goal').value = sel;
  }
  $('goalCancel').onclick = resetGoal;
  $('goalForm').onsubmit = async ev => {
    ev.preventDefault();
    const name = $('goalName').value.trim(), target = amountOf('goalTarget'), opening = amountOf('goalOpening');
    if (!name) return void ($('goalMsg').textContent = 'Isi nama target.');
    if (target === null || opening === null) return void ($('goalMsg').textContent = 'Nominal tidak valid.');
    try { await ctx.store().saveRow('goals', { ...(editGoal ? { id: editGoal.id } : {}), name, target, opening, account_id: $('goalAccount').value || null, deadline: $('goalDeadline').value || null }); resetGoal(); renderGoals(); }
    catch (e) { $('goalMsg').textContent = 'Gagal menyimpan: ' + e.message; }
  };

  // ---------- catat dari teks (notifikasi, email, atau teks yang disalin dari screenshot)
  $('pasteBtn').onclick = () => $('pasteBox').classList.toggle('hide');
  $('pasteGo').onclick = () => {
    const found = Parse.receipt($('pasteText').value, { today: ctx.today(), accounts: db().accounts, history: ctx.history() });
    if (!found.amount) return void ($('pasteMsg').textContent = 'Nominal tidak ditemukan. Pastikan teksnya memuat "Rp".');
    ctx.fill(found);
    $('pasteText').value = ''; $('pasteBox').classList.add('hide'); $('chooser').classList.add('hide'); $('pasteMsg').textContent = '';
    $('msg').textContent = 'Form sudah terisi dari teks. Periksa lalu Simpan.';
  };

  // ---------- pengingat
  const gcal = (title, dates, rule) => 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: title, dates, ctz: 'Asia/Jakarta', recur: rule });
  function renderReminders() {
    const now = ctx.today(), items = [];
    db().bills.forEach(b => Ledger.billDues(b, Ledger.addDays(now, 3)).forEach(d => {
      if (db().transactions.some(t => t.bill_id === b.id && t.bill_month === d.month)) return;
      const n = Ledger.daysBetween(now, d.date);
      items.push(`🔔 ${b.name} ${rp(b.amount)} ${n < 0 ? `terlambat ${-n} hari` : n ? `jatuh tempo ${n} hari lagi` : 'jatuh tempo hari ini'}`);
    }));
    const last = db().transactions.reduce((a, t) => t.date > a && t.date <= now ? t.date : a, '');
    const flags = items.map(t => el('div', 'flag', t));
    if (ctx.checkDue()) flags.push(button('flag', '⚖️ Waktunya cek saldo mingguan. Ketuk di sini.', () => ctx.openCheck()));
    if (last && Ledger.daysBetween(last, now) >= 2) flags.push(el('div', 'flag', `📝 Belum ada catatan sejak ${dmy(last)}.`));
    $('reminders').replaceChildren(...flags);
    const day = now.replace(/-/g, '');
    $('dailyCal').href = gcal('Catat pengeluaran di Arivo', `${day}T214500/${day}T220000`, 'RRULE:FREQ=DAILY');
  }
  const billCal = b => {
    const from = b.due.replace(/-/g, ''), to = Ledger.addDays(b.due, 1).replace(/-/g, '');
    return gcal('Bayar ' + b.name, `${from}/${to}`, b.monthly ? 'RRULE:FREQ=MONTHLY' : 'RRULE:FREQ=DAILY;COUNT=1');
  };

  return { renderBudgets, renderGoals, renderReminders, fillScopes, resetGoal, hint, billCal };
};
