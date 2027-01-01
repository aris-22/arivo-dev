// Perhitungan murni (tanpa DOM), nominal selalu bilangan bulat rupiah.
(function (root) {
  function balances(accounts, txs) {
    const b = {};
    accounts.forEach(a => { b[a.id] = a.opening || 0; });
    txs.forEach(t => {
      if (t.type === 'income' || t.type === 'adjust') b[t.account_id] += t.amount; // adjust boleh negatif
      else if (t.type === 'expense' || t.type === 'save') b[t.account_id] -= t.amount; // save negatif = tarik
      else if (t.type === 'transfer') { b[t.account_id] -= t.amount; b[t.to_account_id] += t.amount; }
    });
    return b;
  }
  function monthSummary(txs, month) { // transfer dan penyesuaian tidak dihitung
    let income = 0, expense = 0;
    txs.filter(t => (t.period || t.date).startsWith(month)).forEach(t => {
      if (t.type === 'income') income += t.amount;
      if (t.type === 'expense') expense += t.amount;
    });
    return { income, expense };
  }
  // Rincian satu bulan menurut kunci (kategori/akun/vendor), terbesar dulu, plus total bulan sebelumnya per kunci
  function breakdown(txs, month, kind, keyOf) {
    const sum = m => {
      const out = new Map();
      txs.filter(t => t.type === kind && (t.period || t.date).startsWith(m)).forEach(t => out.set(keyOf(t), (out.get(keyOf(t)) || 0) + t.amount));
      return out;
    };
    const now = sum(month), prev = sum(shiftMonth(month, -1));
    const total = [...now.values()].reduce((a, b) => a + b, 0);
    const rows = [...now].map(([key, amount]) => ({ key, amount, share: amount / total, change: change(amount, prev.get(key) || 0) }))
      .sort((a, b) => b.amount - a.amount);
    return { total, rows };
  }
  function shiftMonth(month, n) {
    const [y, m] = month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1));
    return d.toISOString().slice(0, 7);
  }
  // Periode gajian diberi nama bulan tempat ia berakhir: gajian tgl 30, "Januari" = 30 Des s.d. 29 Jan.
  // payday <= 1 berarti bulan kalender.
  function dayIn(month, day) {
    const [y, m] = month.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`;
  }
  const addDays = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  function periodOf(date, payday) {
    const m = date.slice(0, 7);
    return payday > 1 && date >= dayIn(m, payday) ? shiftMonth(m, 1) : m;
  }
  function periodRange(month, payday) {
    return payday > 1 ? { start: dayIn(shiftMonth(month, -1), payday), end: addDays(dayIn(month, payday), -1) }
      : { start: month + '-01', end: dayIn(month, 31) };
  }
  // Jatuh tempo sebuah tagihan sampai tanggal `until`. Bulanan: satu per bulan sejak jatuh tempo pertama.
  function billDues(bill, until) {
    const out = [], day = Number(bill.due.slice(8));
    for (let m = bill.due.slice(0, 7); ; m = shiftMonth(m, 1)) {
      const date = bill.monthly ? dayIn(m, day) : bill.due;
      if (date > until) return out;
      out.push({ month: m, date });
      if (!bill.monthly) return out;
    }
  }
  function change(now, prev) { return prev ? Math.round((now - prev) / Math.abs(prev) * 100) : null; }
  function parseAmount(s) {
    const clean = String(s).trim().replace(/^rp\s*/i, '');
    if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(clean)) return null;
    const n = Number(clean.replace(/\./g, ''));
    return n > 999999999999 ? null : n; // di atas 999 miliar pasti salah ketik
  }
  // Terkumpul untuk sebuah target: saldo akun yang diikuti, atau saldo awal ditambah setorannya
  const goalSaved = (g, accounts, txs) => g.account_id && accounts.some(a => a.id === g.account_id)
    ? balances(accounts, txs)[g.account_id]
    : g.opening + txs.filter(t => t.type === 'save' && t.goal_id === g.id).reduce((x, t) => x + t.amount, 0);
  // Tagihan yang belum dibayar sampai tanggal `until`: [{bill, date}]
  const unpaidBills = (db, until) => (db.bills || []).flatMap(b => billDues(b, until).filter(d => !db.transactions.some(t => t.bill_id === b.id && t.bill_month === d.month)).map(d => ({ bill: b, date: d.date })));
  // Belanja rutin per hari: tanpa sewa, dana darurat, dan pembayaran tagihan (tagihan dihitung sendiri)
  const isRoutine = (db, t) => t.type === 'expense' && !t.bill_id && !['Rent', 'Emergency Fund'].includes((db.categories.find(c => c.id === t.category_id) || {}).name);
  const routineDaily = (db, list, elapsed) => elapsed ? list.filter(t => isRoutine(db, t)).reduce((x, t) => x + t.amount, 0) / elapsed : 0;
  const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  // Laju belanja rutin: transaksi jauh di atas kebiasaan dianggap sekali saja, dan 10 hari pertama dicampur laju periode lalu
  function steadyDaily(db, list, elapsed, start) {
    const from = addDays(start, -30), before = summaryTxs(db).filter(t => t.date >= from && t.date < start && isRoutine(db, t)), now = list.filter(t => isRoutine(db, t));
    const cap = Math.max(100000, 5 * median((before.length >= 10 ? before : now).map(t => t.amount))), sum = l => l.filter(t => t.amount < cap).reduce((x, t) => x + t.amount, 0);
    const w = before.length >= 10 ? Math.min(1, elapsed / 10) : 1;
    return { daily: (elapsed ? w * sum(now) / elapsed : 0) + (1 - w) * sum(before) / 30, big: now.filter(t => t.amount >= cap) };
  }
  // Perkiraan akhir periode, dipakai Reports dan Budget. list = pengeluaran periode ini.
  function forecast(db, list, now, start, end) {
    const elapsed = daysBetween(start, now) + 1, left = daysBetween(now, end), daily = steadyDaily(db, list, elapsed, start).daily;
    const spent = list.filter(t => t.type === 'expense').reduce((x, t) => x + t.amount, 0), bills = unpaidBills(db, end).reduce((x, u) => x + u.bill.amount, 0);
    return { daily, total: Math.round((spent + bills + daily * left) / 1000) * 1000 };
  }
  // Keadaan satu anggaran: lewat, akan lewat karena tagihan, terlalu cepat, atau aman.
  // Belanja sekali bayar (sewa, tagihan, atau baru satu transaksi) tidak dianggap terlalu cepat.
  function budgetState(db, amount, list, bills, now, start, end) {
    const sum = l => l.reduce((x, t) => x + t.amount, 0), used = sum(list), due = sum(bills), loose = list.filter(t => isRoutine(db, t)), flex = sum(loose);
    const elapsed = daysBetween(start, now) + 1, time = elapsed / (daysBetween(start, end) + 1), room = amount - (used - flex) - due, rest = amount - used - due;
    const big = sum(steadyDaily(db, list, elapsed, start).big), pace = room - big > 0 ? (flex - big) / (room - big) : 0, state = used > amount ? 'over' : rest < 0 ? 'bills' : elapsed >= 3 && loose.length > 1 && pace > time + .15 ? 'fast' : !flex && used ? 'paid' : used / amount >= .8 ? 'late' : 'ok';
    return { used, due, rest, time, pace, state, perDay: Math.max(0, Math.floor(rest / (daysBetween(now, end) + 1) / 1000) * 1000) };
  }
  // Aman dibelanjakan per hari (dipakai Beranda dan Reports): saldo di luar semua akun target, dikurangi tagihan yang belum
  // dibayar sampai periode berakhir, dibagi sisa hari (hari ini ikut dihitung). Dibatasi sisa anggaran total, atau Kebutuhan + Keinginan bila anggaran total kosong.
  // Batas belanja: {amount, name, parts}. parts = true bila berasal dari 50/30/20, jadi kategori Tabungan tidak ikut dihitung.
  function spendCap(budgets) {
    const total = (budgets || []).find(b => b.scope === 'total'); if (total) return { amount: total.amount, name: 'anggaran total', parts: false };
    const of = n => ((budgets || []).find(b => b.scope === 'bucket' && b.name === n) || {}).amount || 0, need = of('Kebutuhan'), want = of('Keinginan');
    return need && want ? { amount: need + want, name: 'Kebutuhan + Keinginan', parts: true } : null;
  }
  const isSavingCat = (db, id) => { const c = db.categories.find(x => x.id === id); return !!c && bucketOf(c) === 'Tabungan'; };
  function safeDaily(db, expense, now, start, end) {
    const goals = db.goals || [], bal = balances(db.accounts, db.transactions);
    const fund = goals.find(g => /dana darurat/i.test(String(g.name)));
    const held = [...new Set(goals.map(g => g.account_id).filter(id => id in bal))]; // akun yang sama tidak disisihkan dua kali
    const loose = fund && !held.includes(fund.account_id) ? goalSaved(fund, db.accounts, db.transactions) : 0; // Dana Darurat lama tanpa akun
    const reserved = held.reduce((a, id) => a + bal[id], 0) + loose;
    const total = Object.values(bal).reduce((a, b) => a + b, 0);
    const unpaid = unpaidBills(db, end).map(x => x.bill);
    const sum = list => list.reduce((a, b) => a + b.amount, 0), allBills = sum(unpaid);
    const bills = sum(unpaid.filter(b => !held.includes(b.account_id))); // tagihan dari akun target memakai uang yang sudah disisihkan
    const budget = spendCap(db.budgets), parts = !!budget && budget.parts;
    const outside = parts ? summaryTxs(db).filter(t => t.type === 'expense' && t.date >= start && t.date <= end && isSavingCat(db, t.category_id)).reduce((a, t) => a + t.amount, 0) : 0;
    const spent = expense - outside, capBills = parts ? sum(unpaid.filter(b => !isSavingCat(db, b.category_id))) : allBills, cash = Math.max(0, total - reserved);
    const left = daysBetween(now, end) + 1, rest = budget ? budget.amount - spent : null;
    const free = Math.max(0, budget ? Math.min(rest - capBills, cash - bills) : cash - bills);
    return { fund, held, reserved, total, budget, cash, bills, allBills, capBills, spent, outside, left, rest, free, perDay: Math.floor(free / left / 1000) * 1000 };
  }
  // Rincian jatah harian. Ada dua batas, saldo dan anggaran; yang lebih kecil dipakai (used), satunya jadi pembanding (other).
  function safeParts(x, goals) {
    const names = (goals || []).filter(g => x.held.includes(g.account_id) || g === x.fund).map(g => g.name).join(', ');
    const cash = { key: 'cash', title: 'Limited by Balance', name: 'Saldo tersedia', left: x.total - x.reserved - x.bills,
      rows: [['Saldo semua akun', x.total], ...(x.reserved ? [[`Disisihkan untuk ${names}`, -x.reserved]] : []), ...(x.bills ? [['Tagihan belum dibayar', -x.bills]] : [])] };
    if (!x.budget) return { used: cash, other: null, perDay: x.perDay, days: x.left };
    const plan = { key: 'budget', title: 'Limited by Budget', name: 'Sisa anggaran', left: x.rest - x.capBills,
      rows: [[x.budget.name.replace(/^a/, 'A'), x.budget.amount], [`Sudah terpakai (${Math.round(x.spent / x.budget.amount * 100)}%)`, -x.spent], ...(x.capBills ? [['Tagihan belum dibayar', -x.capBills]] : [])] };
    const short = cash.left < plan.left;
    return { used: short ? cash : plan, other: short ? plan : cash, perDay: x.perDay, days: x.left };
  }
  // Untuk ringkasan (bukan saldo): transfer ke akun target (+) atau keluar darinya (-) dibaca sebagai tabungan, bukan pemasukan/pengeluaran.
  // Talangan kantor memakai kolom tag (ikut tersinkron): 'talangan' pada biaya, 'cair' atau 'cair:<id pemasukan>' bila sudah diganti,
  // 'ganti' pada pemasukan penggantinya. Keduanya bukan pengeluaran/pemasukan.
  const hasTag = (t, x) => (t.tags || []).includes(x);
  const isClaim = t => (t.type === 'expense' && hasTag(t, 'talangan')) || (t.type === 'income' && hasTag(t, 'ganti'));
  function pendingClaims(txs) {
    const ids = new Set(txs.map(t => t.id));
    return txs.filter(t => t.type === 'expense' && hasTag(t, 'talangan') && !(t.tags || []).some(x => x === 'cair' || (x.startsWith('cair:') && ids.has(x.slice(5)))));
  }
  // Bagian patungan yang belum dibayar teman memakai mekanisme yang sama, ditambah tag 'teman'
  const friendPending = txs => pendingClaims(txs).filter(t => hasTag(t, 'teman')), officePending = txs => pendingClaims(txs).filter(t => !hasTag(t, 'teman'));
  // Pembayaran teman yang ikut dihapus bersama bagiannya, kecuali masih dipakai bagian lain yang tidak dihapus
  function friendPayments(txs, ids) {
    const links = t => t.type === 'expense' && hasTag(t, 'teman') ? t.tags.filter(x => x.startsWith('cair:')).map(x => x.slice(5)) : [];
    const paid = new Set(txs.filter(t => ids.has(t.id)).flatMap(links)), still = new Set(txs.filter(t => !ids.has(t.id)).flatMap(links));
    return txs.filter(t => paid.has(t.id) && !still.has(t.id) && !ids.has(t.id) && t.type === 'income' && hasTag(t, 'teman'));
  }
  // Teman yang mungkin membayar lewat uang masuk ini: nominalnya sama dan patungannya tidak lebih baru dari 3 hari sesudahnya
  const friendMatches = (txs, { date, amount }) => friendPending(txs).filter(t => t.amount === amount && !!date && daysBetween(date, t.date) <= 3).sort((a, b) => a.date.localeCompare(b.date));
  // Bagian rata untuk tiap teman, dibulatkan ke atas ke ribuan; selisihnya mengurangi jatah sendiri
  function evenShare(total, friends) {
    if (!total || !friends) return 0;
    const up = Math.ceil(total / (friends + 1) / 1000) * 1000;
    return up * friends <= total && up * friends >= total / 2 && total - up * friends > 0 ? up : Math.floor(total / (friends + 1));
  }
  // Patungan: total dibayar dari satu akun, friends = [{ name, share, got, to, back }] (got = uang diterima, kembalian dari back).
  // Hasil: jatah sendiri, pindah uang antar akun, yang belum dibayar, perubahan saldo, dan mutasi aslinya.
  function splitPlan({ total, account, friends }) {
    const sum = list => list.reduce((a, b) => a + b, 0), mine = total - sum(friends.map(f => f.share)), moves = [], owed = [], change = {}, lines = [{ account, amount: -total }];
    const add = (id, n) => { change[id] = (change[id] || 0) + n; };
    const move = (from, to, amount, name) => {
      if (from === to || !amount) return;
      const same = moves.find(m => m.from === from && m.to === to), back = moves.find(m => m.from === to && m.to === from), m = same || back;
      if (!m) return void moves.push({ from, to, amount, names: [name] });
      if (!m.names.includes(name)) m.names.push(name);
      m.amount += same ? amount : -amount;
      if (m.amount < 0) Object.assign(m, { from, to, amount: -m.amount });
    };
    add(account, -total);
    friends.forEach(f => {
      const kept = Math.min(f.got, f.share), extra = Math.max(0, f.got - f.share);
      if (f.got) { add(f.to, f.got); lines.push({ account: f.to, amount: f.got }); }
      if (extra) { add(f.back, -extra); lines.push({ account: f.back, amount: -extra }); }
      move(account, f.to, kept, f.name); move(f.back, f.to, extra, f.name);
      if (f.share > kept) owed.push({ name: f.name, amount: f.share - kept });
    });
    return { mine, moves: moves.filter(m => m.amount), owed, change, lines };
  }
  function summaryTxs(db) {
    const goals = db.goals || [], linked = new Set(goals.map(g => g.account_id).filter(Boolean));
    const save = (t, amount) => ({ ...t, type: 'save', amount });
    return db.transactions.map(t => {
      if (isClaim(t)) return { ...t, type: 'claim' };
      if (t.type === 'transfer') { const d = (linked.has(t.to_account_id) ? 1 : 0) - (linked.has(t.account_id) ? 1 : 0); return d ? save(t, d * t.amount) : t; }
      return t;
    });
  }
  // Titik ribuan saat mengetik. Teks yang berisi huruf atau koma dibiarkan apa adanya.
  function groupTyping(value, caret) {
    if (!/^-?[\d.]*$/.test(value)) return null;
    const sign = value[0] === '-' ? '-' : '', digits = value.replace(/\D/g, '');
    const text = sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    let left = value.slice(0, caret).replace(/\D/g, '').length, pos = sign.length;
    while (left && pos < text.length) if (text[pos++] !== '.') left--;
    return { text, pos };
  }
  // Nominal di form boleh berupa hitungan: 25.000+20.000. Kali dan bagi lebih dulu, hasil dibulatkan. Bisa negatif; null bila tidak valid.
  function amountOf(text) {
    let s = String(text).replace(/^\s*rp/i, '').replace(/\s/g, '').replace(/[*xX]/g, '×').replace(/[/:]/g, '÷').replace(/−/g, '-');
    const minus = s[0] === '-'; if (minus) s = s.slice(1);
    s = s.replace(/[-+×÷]$/, '');
    const nums = s.split(/[-+×÷]/).map(parseAmount), ops = s.match(/[-+×÷]/g) || [];
    if (nums.some(n => n === null)) return null;
    const sums = [minus ? -nums[0] : nums[0]];
    for (let i = 0; i < ops.length; i++) {
      const n = nums[i + 1], last = sums.length - 1;
      if (ops[i] === '×') sums[last] *= n; else if (ops[i] === '÷') { if (!n) return null; sums[last] /= n; } else sums.push(ops[i] === '-' ? -n : n);
    }
    const out = Math.round(sums.reduce((a, b) => a + b, 0));
    return Math.abs(out) > 999999999999 ? null : out || 0;
  }
  // Titik ribuan untuk nominal yang boleh berisi tanda hitung
  function groupMath(value, caret) {
    const clean = v => v.replace(/[*xX]/g, '×').replace(/[/:]/g, '÷').replace(/−/g, '-').replace(/[^\d+×÷-]/g, '').replace(/[-+×÷]+(?=[-+×÷])/g, '').replace(/^[+×÷]/, '');
    const text = clean(value).replace(/\d+/g, d => d.replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
    let left = clean(value.slice(0, caret)).length, pos = 0;
    while (left && pos < text.length) if (text[pos++] !== '.') left--;
    return { text, pos };
  }
  // 50/30/20: Keinginan dan Tabungan didaftar, sisanya Kebutuhan
  const WANT_GROUPS = ['Shopping', 'Entertainment', 'Travel', 'Other Services'];
  const WANT_NAMES = ['Jajan', 'Coffee Shop', 'Restaurant', 'Fast Food', 'Food delivery', 'Alcoholic Beverages', 'Bakery & Cake Shop'];
  const bucketOf = c => c.name === 'Emergency Fund' || c.grp === 'Investment' ? 'Tabungan' : WANT_GROUPS.includes(c.grp) || WANT_NAMES.includes(c.name) ? 'Keinginan' : 'Kebutuhan';

  // Tabungan bersih untuk anggaran: setoran (transfer ke akun target dikurangi yang keluar, dan kategori Tabungan)
  // dikurangi belanja langsung dari akun target. Talangan kantor tidak ikut.
  function netSaving(db, inside) {
    const linked = new Set((db.goals || []).map(g => g.account_id).filter(Boolean)), sum = { put: 0, spent: 0 };
    summaryTxs(db).filter(inside).forEach(t => {
      if (t.type === 'save') sum.put += t.amount;
      if (t.type !== 'expense') return;
      if (bucketOf(db.categories.find(c => c.id === t.category_id) || {}) === 'Tabungan') sum.put += t.amount;
      if (linked.has(t.account_id)) sum.spent += t.amount;
    });
    return { ...sum, net: sum.put - sum.spent };
  }

  // Pengeluaran yang berulang kira-kira sebulan sekali dengan nominal mirip
  function recurring(transactions, categories, today, bills, skip) {
    const groups = new Map(), taken = bills.map(b => b.name.toLowerCase());
    transactions.forEach(t => {
      if (t.type !== 'expense' || t.bill_id || t.date > today || hasTag(t, 'teman')) return;
      const name = (t.vendor || '').trim() || (categories.find(c => c.id === t.category_id) || {}).name;
      if (!name) return;
      const key = name.toLowerCase();
      if (!groups.has(key)) groups.set(key, { key, name, rows: [] });
      groups.get(key).rows.push(t);
    });
    const found = [];
    groups.forEach(g => {
      if (taken.includes(g.key) || skip.includes(g.key)) return;
      const rows = g.rows.sort((a, b) => a.date.localeCompare(b.date)), n = rows.length;
      if (n < 2 || !rows.slice(1).every((t, i) => { const d = daysBetween(rows[i].date, t.date); return d >= 24 && d <= 38; })) return;
      const sorted = rows.map(t => t.amount).sort((a, b) => a - b), mid = sorted[Math.floor((n - 1) / 2)];
      const slack = n > 2 ? .2 : .1, last = rows[n - 1];
      if (mid < 10000 || sorted.some(v => Math.abs(v - mid) > mid * slack) || daysBetween(last.date, today) > 45) return;
      const day = Number(last.date.slice(8));
      let month = last.date.slice(0, 7), due;
      do {
        month = shiftMonth(month, 1);
        const size = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate();
        due = `${month}-${String(Math.min(day, size)).padStart(2, '0')}`;
      } while (due < today);
      found.push({ key: g.key, name: g.name, amount: last.amount, count: n, due, category_id: last.category_id, account_id: last.account_id });
    });
    return found.sort((a, b) => b.amount - a.amount).slice(0, 5);
  }

  // Akun yang dipakai target Dana Darurat (null bila belum ditautkan)
  function fundAccountId(goals) { const g = (goals || []).find(x => /dana darurat/i.test(String(x.name))); return g && g.account_id || null; }
  // Pengeluaran yang mungkin sama dengan patungan ini: tanggal dan akun sama, nominalnya total atau jatah sendiri
  function splitTwins(txs, { date, account, total, mine }) {
    return txs.filter(t => t.type === 'expense' && !t.demo && t.date === date && t.account_id === account && !hasTag(t, 'teman') && (t.amount === total || (mine > 0 && t.amount === mine) || hasTag(t, 'mutasi:-' + total)));
  }
  const api = { steadyDaily, spendCap, unpaidBills, routineDaily, forecast, budgetState, netSaving, fundAccountId, summaryTxs, isClaim, pendingClaims, friendPending, officePending, evenShare, splitPlan, splitTwins, friendPayments, friendMatches, bucketOf, recurring, balances, monthSummary, breakdown, shiftMonth, change, parseAmount, amountOf, groupMath, groupTyping, goalSaved, safeDaily, safeParts, periodOf, periodRange, billDues, daysBetween, addDays };
  if (typeof module !== 'undefined') module.exports = api; else root.Ledger = api;
})(this);
