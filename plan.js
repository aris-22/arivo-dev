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
  const saving = date => { const p = Ledger.periodOf(date, ctx.cut()); return Ledger.netSaving(db(), t => Ledger.periodOf(t.date, ctx.cut()) === p); };
  const used = (b, date, skip) => isSaving(b) ? saving(date).net : periodTx(date).filter(t => t.id !== skip && matches(b, t)).reduce((x, t) => x + t.amount, 0);
  const label = b => b.scope === 'total' ? 'Total pengeluaran' : b.name;

  // Berapa pemasukan yang sudah diberi pos, dan pembagian pemakaiannya
  function renderAllocation(now) {
    const m = Ledger.periodOf(now, ctx.cut()), of = month => Ledger.summaryTxs(db()).filter(t => Ledger.periodOf(t.date, ctx.cut()) === month);
    const incomeOf = month => of(month).filter(t => t.type === 'income').reduce((x, t) => x + t.amount, 0);
    const current = incomeOf(m), income = current || incomeOf(Ledger.shiftMonth(m, -1));
    const sum = scope => db().budgets.filter(b => b.scope === scope).reduce((x, b) => x + b.amount, 0);
    const given = sum('bucket') || sum('total') || sum('group') || sum('category'), left = income - given;
    const names = ['Kebutuhan', 'Keinginan', 'Tabungan'], colors = ['var(--c1)', 'var(--c2)', 'var(--c3)'], use = [0, 0, 0];
    of(m).forEach(t => { if (t.type === 'expense') use[names.indexOf(Ledger.bucketOf(cat(t.category_id)))] += t.amount; });
    use[2] = saving(now).net;
    const strip = values => {
      const bar = el('div', 'alloc'), total = Math.max(income, values.reduce((x, v) => x + Math.max(v, 0), 0)) || 1;
      values.forEach((v, i) => { const s = el('i'); s.style.width = Math.max(v, 0) / total * 100 + '%'; s.style.background = colors[i]; bar.append(s); }); return bar;
    };
    const legend = el('div', 'trio');
    names.forEach((n, i) => {
      const c = el('div'), dot = el('span', 'dot'), title = el('div', 'mute'); dot.style.background = colors[i]; title.append(dot, n);
      c.append(title, el('div', 'num', rp(use[i])), el('div', 'mute', income ? `${Math.round(use[i] / income * 100)}% dari ${[50, 30, 20][i]}%` : '')); legend.append(c);
    });
    const cap = Ledger.spendCap(db().budgets);
    if (cap && cap.parts) {
      const { start, end } = Ledger.periodRange(m, ctx.cut()), s = Ledger.safeDaily(db(), use[0] + use[1], now, start, end), free = s.rest - s.capBills, amt = n => (db().budgets.find(b => b.scope === 'bucket' && b.name === n) || {}).amount || 0;
      const track = el('div', 'alloc'); [[use[0], colors[0]], [use[1], colors[1]], [s.capBills, 'var(--mute)']].forEach(([v, c]) => { const i = el('i'); i.style.width = Math.max(v, 0) / Math.max(cap.amount, use[0] + use[1] + s.capBills) * 100 + '%'; i.style.background = c; track.append(i); });
      [...legend.children].forEach((c, i) => { c.lastChild.textContent = `dari ${rp(amt(names[i]))}`; });
      return void $('allocation').replaceChildren(el('div', 'mute', free < 0 ? '⚠️ Lewat anggaran' : 'Sisa untuk belanja'), el('div', 'hero' + (free < 0 ? ' out' : ''), rp(Math.abs(free))), el('div', 'mute', `${rp(s.perDay)} per hari · ${s.left} hari lagi`), track,
        el('div', 'mute', `Terpakai ${rp(use[0] + use[1])} · tagihan ${rp(s.capBills)} · batas ${rp(cap.amount)}`), legend, ...(left ? [el('div', 'mute', left < 0 ? `⚠️ Anggaran melebihi pemasukan ${rp(-left)}` : `Belum dialokasikan ${rp(left)}`)] : []));
    }
    $('allocation').replaceChildren(el('div', 'mute', left < 0 ? '⚠️ Anggaran melebihi pemasukan' : 'Belum dialokasikan'), el('div', 'hero' + (left < 0 ? ' out' : ''), rp(Math.abs(left))),
      el('div', 'mute', `Pemasukan ${rp(income)}${current || !income ? '' : ' (periode lalu)'} · dialokasikan ${rp(given)}`),
      el('div', 'mute', 'Target 50/30/20'), strip([income * .5, income * .3, income * .2]), el('div', 'mute', 'Pemakaian periode ini'), strip(use), legend);
  }
  function renderBudgets() {
    const now = ctx.today(), { start, end } = Ledger.periodRange(Ledger.periodOf(now, ctx.cut()), ctx.cut());
    const left = Ledger.daysBetween(now, end) + 1, elapsed = Ledger.daysBetween(start, now) + 1;
    const order = { total: 0, bucket: 1, group: 2, category: 3 }, spent = periodTx(now), total = spent.reduce((x, t) => x + t.amount, 0), unpaid = Ledger.unpaidBills(db(), end).map(u => u.bill);
    // Jatah harian dan perkiraan akhir memakai rumus yang sama dengan Beranda dan Reports
    const safe = Ledger.safeDaily(db(), total, now, start, end), guess = Ledger.forecast(db(), spent, now, start, end).total, rough = elapsed < 3;
    const rows = [...db().budgets].sort((a, b) => order[a.scope] - order[b.scope] || b.amount - a.amount).map(b => {
      const x = isSaving(b) ? null : Ledger.budgetState(db(), b.amount, spent.filter(t => matches(b, t)), unpaid.filter(u => matches(b, u)), now, start, end);
      if (x && b.scope === 'total') { x.perDay = safe.perDay; if (['ok', 'late', 'paid'].includes(x.state) && !rough && guess > b.amount) x.state = 'guess'; }
      return { b, x, alert: !!x && ['over', 'bills', 'fast', 'guess'].includes(x.state) };
    });
    $('budgetRange').textContent = `Periode ${dmy(start)} – ${dmy(end)}`;
    renderAllocation(now);
    const SAY = { over: () => '⛔ Lewat anggaran', bills: x => `⛔ Akan lewat ${rp(-x.rest)} setelah tagihan`, fast: x => `⚠️ Lebih cepat dari waktunya`, guess: x => `⚠️ Diperkirakan lewat ${rp(guess - x.amount)}`,
      paid: () => '✅ Tagihan rutin sudah dibayar', late: () => '✅ Hampir habis, sesuai waktunya', ok: () => '✅ Aman' };
    const TONE = { over: 'var(--bad)', bills: 'var(--bad)', fast: '#eda100', guess: '#eda100' };
    const card = ({ b, x, alert }) => {
      const u = x ? x.used : used(b, now), r = u / b.amount, c = el('button', 'card budget' + (b.scope === 'total' ? ' total' : '') + (alert ? x.state === 'over' || x.state === 'bills' ? ' over' : ' warn' : '')), head = el('div', 'line'); c.type = 'button'; c.onclick = () => openBudget(b, start, end);
      head.append(el('div', '', `${b.scope === 'total' ? '💰' : b.scope === 'bucket' ? { Kebutuhan: '🏠', Keinginan: '🎈', Tabungan: '🎯' }[b.name] : Charts.icon(b.name, (db().categories.find(k => k.name === b.name) || {}).grp || b.name)} ${label(b)}`), el('div', 'num', `${Math.round(r * 100)}%`));
      c.append(head);
      if (!x) { // Tabungan: makin cepat terisi makin baik
        const kept = saving(now), track = bar(r, r >= 1 ? 'var(--acc)' : u < 0 ? '#eda100' : 'var(--c3)');
        c.append(el('div', 'big', rp(u)), el('div', 'mute', `tabungan bersih dari target ${rp(b.amount)}`), track);
        if (kept.spent) c.append(el('div', 'mute', `Disetor ${rp(kept.put)} · dibelanjakan dari akun target ${rp(kept.spent)}`));
        c.append(el('div', 'mute', r >= 1 ? '✅ Target tercapai' : u < 0 ? '⚠️ Tabungan terpakai melebihi setoran' : '🎯 Belum tercapai')); return c;
      }
      const track = bar(r, TONE[x.state] || 'var(--acc)'), mark = el('b', 'mark'); mark.style.left = x.time * 100 + '%'; mark.setAttribute('aria-hidden', 'true'); track.append(mark);
      c.append(el('div', b.scope === 'total' ? 'hero' : 'big', rp(Math.abs(b.amount - u))), el('div', 'mute', `${b.amount >= u ? 'sisa' : 'lewat'} · terpakai ${rp(u)} dari ${rp(b.amount)}`), track, el('div', 'state', SAY[x.state]({ ...x, amount: b.amount })));
      const more = ['', x.due ? `Tagihan belum dibayar ${rp(x.due)}` : '', x.rest > 0 && x.state !== 'paid' ? (x.perDay ? `Jatah ${rp(x.perDay)}/hari sampai ${dmy(end)}` : `Sisa ini untuk ${left} hari`) : ''].filter(Boolean);
      if (more.length) c.append(el('div', 'mute', more.join(' · ')));
      if (b.scope === 'total' && u) c.append(el('div', 'mute', `Perkiraan akhir periode ${rp(guess)}, termasuk tagihan${rough ? '. Masih kasar, baru ' + elapsed + ' hari' : ''}`));
      return c;
    };
    const part = (title, list, note) => { if (!list.length) return []; const h = el('div', 'budgetHead'); h.append(el('span', '', `${title} · ${list.length}`), el('span', 'mute', note || '')); return [h, ...list.map(card)]; };
    const main = rows.filter(x => x.b.scope === 'total'), rest = rows.filter(x => x.b.scope !== 'total' && x.x), bad = { over: 0, bills: 1, fast: 2 };
    $('budgetList').replaceChildren(...(rows.length ? [el('div', 'mute', `Hari ke-${elapsed} dari ${elapsed + left - 1} (garis tegak). Ketuk kartu untuk mengubah.`), ...main.map(card),
      ...part('Needs Attention', rest.filter(x => x.alert).sort((a, b) => bad[a.x.state] - bad[b.x.state] || b.x.used / b.b.amount - a.x.used / a.b.amount)),
      ...part('On Track', rest.filter(x => !x.alert)), ...part('Savings', rows.filter(x => !x.x))]
      : [el('p', 'mute', 'Belum ada anggaran. Mulai dari total per periode, lalu tambah per kategori kalau perlu.')]));
  }
  // Rincian satu anggaran: ubah nominal, lihat transaksinya, atau hapus
  let opened = null;
  function openBudget(b, start, end) {
    opened = b; $('budName').textContent = label(b); $('budAmount').value = b.amount.toLocaleString('id-ID'); $('budMsg').textContent = ''; $('budDel').textContent = 'Hapus anggaran';
    const list = (isSaving(b) ? [] : Ledger.summaryTxs(db()).filter(t => t.type === 'expense' && t.date >= start && t.date <= end && matches(b, t))).sort((x, y) => y.date.localeCompare(x.date) || y.amount - x.amount);
    const draw = n => {
      const parts = list.slice(0, n).map(t => ctx.row(db().transactions.find(x => x.id === t.id)));
      if (list.length > n) parts.push(button('', `Tampilkan semua (${list.length})`, () => draw(list.length)));
      $('budList').replaceChildren(...(parts.length ? parts : [el('p', 'mute', isSaving(b) ? 'Dihitung dari transfer ke dan dari akun target tabungan.' : 'Belum ada pengeluaran di periode ini.')]));
    };
    $('budCount').textContent = isSaving(b) ? '' : `${list.length} transaksi · ${rp(list.reduce((x, t) => x + t.amount, 0))}`;
    draw(8); $('budSheet').classList.remove('hide'); $('budSheet').querySelector('.formPanel').scrollTop = 0;
  }
  // Mengetuk transaksi membuka form edit, jadi rincian ini ditutup dulu
  $('budList').addEventListener('click', ev => { if (ev.target.closest('.row')) $('budSheet').classList.add('hide'); }, true);
  $('budForm').onsubmit = async ev => {
    ev.preventDefault(); const amount = amountOf('budAmount'), old = { ...opened };
    if (!amount) return void ($('budMsg').textContent = 'Nominal tidak valid. Contoh: 500000 atau 500.000');
    try { await ctx.store().saveRow('budgets', { ...opened, amount }); $('budSheet').classList.add('hide'); renderBudgets(); hint(); ctx.toast('Anggaran diubah', async () => { await ctx.store().saveRow('budgets', old); renderBudgets(); hint(); }); }
    catch (e) { $('budMsg').textContent = 'Gagal menyimpan: ' + e.message; }
  };
  $('budDel').onclick = async () => {
    if ($('budDel').textContent !== 'Ketuk lagi untuk menghapus') return void ($('budDel').textContent = 'Ketuk lagi untuk menghapus');
    const old = { ...opened }; await ctx.store().removeRow('budgets', old.id); $('budSheet').classList.add('hide'); renderBudgets(); hint();
    ctx.toast('Anggaran dihapus', async () => { await ctx.store().saveRow('budgets', old); renderBudgets(); hint(); });
  };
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
    try { await ctx.store().saveRow('budgets', { ...(old ? { id: old.id } : {}), scope, name, amount }); $('budgetForm').reset(); $('budgetMsg').textContent = ''; $('budgetSheet').classList.add('hide'); renderBudgets(); hint(); }
    catch (e) { $('budgetMsg').textContent = 'Gagal menyimpan: ' + e.message; }
  };

  // Sisa jatah saat mencatat pengeluaran
  function hint() {
    const box = $('budgetHint'); box.replaceChildren();
    const type = ctx.type(), amount = Math.max(0, Ledger.amountOf($('amount').value) || 0), from = $('account').value;
    // Belanja atau transfer keluar dari akun dana darurat: ingatkan, tidak menghalangi
    if (type === 'expense' || type === 'transfer') db().goals.filter(g => g.account_id === from).forEach(g => {
      const old = db().transactions.find(t => t.id === ctx.editingId()), back = old && old.account_id === from && old.type !== 'income' ? old.amount : 0;
      box.append(el('div', 'near', `🛟 Ini memakai ${g.name}${amount ? `. Sisa ${rp(savedOf(g) + back - amount)} setelah ini` : ` (${rp(savedOf(g))})`}`));
    });
    if (type !== 'expense' || $('claim').checked) return;
    const c = cat($('category').value), date = $('date').value || ctx.today(), typed = Math.max(0, Ledger.amountOf($('amount').value) || 0);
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
    $('goalAccount').replaceChildren(...db().accounts.map(a => new Option(a.name, a.id)));
    $('goalAccount').value = id || '';
  }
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
      foot.append(button('mini', 'Ubah', () => {
        resetGoal(); editGoal = g; $('goalName').value = g.name; $('goalTarget').value = g.target ? g.target.toLocaleString('id-ID') : ''; $('goalDeadline').value = g.deadline || ''; fillGoalAccounts(g.account_id);
        $('goalTitle').textContent = 'Edit Goal'; $('goalCancel').classList.remove('hide'); $('goalSheet').classList.remove('hide');
      }), twoTap('Hapus', async () => { await ctx.store().removeRow('goals', g.id); renderGoals(); ctx.refresh(); }));
      card.append(foot); return card;
    }) : [el('p', 'mute', 'Belum ada target tabungan.')]));
    const sel = $('goal').value; $('goal').replaceChildren(...db().goals.filter(g => !linked(g)).map(g => new Option(g.name, g.id))); if (sel) $('goal').value = sel;
  }
  $('goalCancel').onclick = () => { resetGoal(); $('goalSheet').classList.add('hide'); };
  $('goalForm').onsubmit = async ev => {
    ev.preventDefault();
    const name = $('goalName').value.trim(), target = amountOf('goalTarget');
    if (!name) return void ($('goalMsg').textContent = 'Isi nama target.');
    if (target === null) return void ($('goalMsg').textContent = 'Nominal tidak valid.');
    if (!$('goalAccount').value) return void ($('goalMsg').textContent = 'Pilih akun yang diikuti. Buat akunnya dulu di Kelola jika belum ada.');
    try { await ctx.store().saveRow('goals', { ...(editGoal ? { id: editGoal.id } : {}), name, target, opening: 0, account_id: $('goalAccount').value, deadline: $('goalDeadline').value || null }); resetGoal(); $('goalSheet').classList.add('hide'); renderGoals(); }
    catch (e) { $('goalMsg').textContent = 'Gagal menyimpan: ' + e.message; }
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
    const build = inBell => {
      const flags = items.map(t => button('flag', t, () => { $('quickMenu').classList.add('hide'); ctx.openBills(); }));
      const office = Ledger.officePending(db().transactions);
      if (inBell && office.length) flags.push(button('flag', `🧾 Menunggu diganti kantor: ${rp(office.reduce((a, t) => a + t.amount, 0))} · ${office.length} transaksi`, () => { $('quickMenu').classList.add('hide'); $('claimBanner').click(); }));
      const friend = Ledger.friendPending(db().transactions), names = new Set(friend.map(t => t.vendor));
      if (inBell && friend.length) flags.push(button('flag', `👥 Teman belum bayar: ${rp(friend.reduce((a, t) => a + t.amount, 0))} · ${names.size} orang`, () => { $('quickMenu').classList.add('hide'); $('oweBanner').click(); }));
      if (ctx.checkDue()) flags.push(button('flag', '⚖️ Waktunya cek saldo mingguan. Ketuk di sini.', () => { $('quickMenu').classList.add('hide'); ctx.openCheck(); }));
      if (last && Ledger.daysBetween(last, now) >= 2) flags.push(el('div', 'flag', `📝 Belum ada catatan sejak ${dmy(last)}.`));
      return flags;
    };
    const flags = build(), menu = build(true);
    $('reminders').replaceChildren(...flags);
    $('qmList').replaceChildren(...menu);
    $('bellBtn').classList.toggle('hide', !menu.length); $('bellBtn').dataset.n = menu.length;
    if (!menu.length) $('quickMenu').classList.add('hide');
    const day = now.replace(/-/g, '');
    $('dailyCal').href = gcal('Catat pengeluaran di Arivo', `${day}T214500/${day}T220000`, 'RRULE:FREQ=DAILY');
  }
  const billCal = b => {
    const from = b.due.replace(/-/g, ''), to = Ledger.addDays(b.due, 1).replace(/-/g, '');
    return gcal('Bayar ' + b.name, `${from}/${to}`, b.monthly ? 'RRULE:FREQ=MONTHLY' : 'RRULE:FREQ=DAILY;COUNT=1');
  };

  return { openBudget, renderBudgets, renderGoals, renderReminders, fillScopes, resetGoal, hint, billCal };
};
