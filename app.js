(async function () {
  const $ = id => document.getElementById(id);
  try { window.PRIVATE = localStorage.getItem('bukukas-privacy') === '1'; } catch (e) {}
  // Fase capture: titik sudah terpasang sebelum saran dan hitungan lain membaca nilainya
  document.addEventListener('input', e => {
    const f = e.target;
    if (f.id === 'amount') { // boleh berisi hitungan
      const m = Ledger.groupMath(f.value, f.selectionStart || 0);
      if (m.text !== f.value) { f.value = m.text; if (document.activeElement === f) f.setSelectionRange(m.pos, m.pos); }
      return;
    }
    if (f.tagName !== 'INPUT' || f.getAttribute('inputmode') !== 'numeric' || f.type !== 'text') return;
    const out = Ledger.groupTyping(f.value, f.selectionStart);
    if (out && out.text !== f.value) { f.value = out.text; f.setSelectionRange(out.pos, out.pos); }
  }, true);
  // Harga aset boleh berkoma, jadi titik baru dipasang setelah selesai diketik
  document.addEventListener('change', e => { const f = e.target; if ((f.id === 'assetBuy' || f.id === 'assetPrice') && /^\d{4,}$/.test(f.value)) f.value = Number(f.value).toLocaleString('id-ID'); }, true);
  const rp = n => window.PRIVATE ? 'Rp•••' : (n < 0 ? '-' : '') + 'Rp' + Math.abs(n).toLocaleString('id-ID');
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  let payday = 30, byPayday = true;
  try { payday = Number(localStorage.getItem('bukukas-payday')) || 30; byPayday = localStorage.getItem('bukukas-calendar') !== '1'; } catch (e) {}
  const cut = () => byPayday ? payday : 1;
  // Tanggal gajian disimpan bersama data supaya sama di semua perangkat dan di laporan email
  function usePayday() {
    if (!(db.settings && db.settings.payday) && payday !== 30) db.settings = { ...db.settings, payday, t: 1 };
    const next = db.settings && db.settings.payday; if (!next || next === payday) return false;
    payday = next; try { localStorage.setItem('bukukas-payday', payday); } catch (e) {}
    return true;
  }
  const thisPeriod = () => Ledger.periodOf(today(), cut());
  const dmy = d => new Date(d + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  const rangeText = m => { const r = Ledger.periodRange(m, cut()); return `${dmy(r.start)} – ${dmy(r.end)}`; };
  const TYPES = { expense: 'Keluar', income: 'Masuk', transfer: 'Transfer', save: 'Tabung', adjust: 'Sesuaikan' };
  const SEED_ACCOUNTS = ['BTN', 'GoPay', 'Sea Bank', 'Cash'];
  // Daftar kategori persis seperti di Finku (26 Des 2026). Kelompok dipakai di laporan.
  const EXPENSE_GROUPS = {
    'Food & Beverage': 'Food & Beverage|Restaurant|Food delivery|Coffee Shop|Fast Food|Alcoholic Beverages|Bakery & Cake Shop|Jajan',
    'Transportation': 'Transportation|Online Ride|Public Transportation|Parking Fee|Fuel|Vehicle Maintenance|Toll Fee',
    'Household Needs': 'Household Needs|Monthly Groceries|Bathroom Supplies|Kitchen Supplies|Home Services|Home Furnishings',
    'Bills & Utilities': 'Bills & Utilities|Phone, Mobile & Internet|Electricity|Water|Rent',
    'Pets': 'Pets|Pet Food Supply|Pet Care|Veterinarian',
    'Family': 'Family|Parents|Spouse|Children|Siblings & Friends',
    'Shopping': 'Shopping|Clothing|Electronics|Accessories|Skincare|E-Cigarettes & Vape',
    'Health & Sports': 'Health & Sports|Doctor|Pharmacy|Insurance|Sports|Salon',
    'Donations & Gifts': 'Donations & Gifts|Donation|Gift',
    'Travel': 'Travel|Tickets|Accommodation|Vehicle Rental',
    'Entertainment': 'Entertainment|Subscription (Netflix, Disney, Vidio)|Movie Tickets|Game Vouchers',
    'Education': 'Education|Books|Online Course|Online Webinar',
    'Loans': 'Loans|Credit Card|Online Loan|Vehicle Installment|Home Installment',
    'Investment': 'Investment|Gold|Mutual Fund|Stocks|Crypto',
    'Business': 'Business|Marketing|Goods Delivery|Product Supply',
    'Other Financial Expenses': 'Other Financial Expenses|Admin Fees|Cash Withdrawal|E-Wallet Top Up|Tax Payment|Emergency Fund',
    'Other Services': 'Other Services|Electronics Repair|Printing|Other Subscriptions|Logistics',
    'Others': 'Others'
  };
  // Yang tersering dipakai diurutkan lebih dulu
  const FREQUENT = ['Food & Beverage', 'Jajan', 'Online Ride', 'Parents', 'Monthly Groceries', 'Coffee Shop', 'Admin Fees', 'Home Furnishings'];
  const SEED_CATS = [
    ...Object.entries(EXPENSE_GROUPS).flatMap(([grp, names]) => names.split('|').map(name => ({ name, grp, kind: 'expense' })))
      .map((c, i) => ({ ...c, sort: FREQUENT.includes(c.name) ? FREQUENT.indexOf(c.name) : 100 + i })),
    ...['Salary', 'Bonus', 'Pocket Money', 'Additional Income', 'Business', 'Investment', 'Gift', 'Loans', 'Incoming Transfer']
      .map((name, sort) => ({ name, grp: name, sort, kind: 'income' }))
  ];
  // Sambungan ke Google Sheets (alamat web app dan kunci) disimpan di perangkat ini saja
  const loadJson = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const keepJson = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch (e) {} };
  const loadSync = () => loadJson('bukukas-sync');
  const FULL = 'Penyimpanan perangkat penuh, perubahan belum tersimpan di sini.';
  let claims = { renderBanner() {} }, split = { renderBanner() {} };
  let changed = null, checkDue = () => false, openCheck = null;
  let plan = null, pilih = null, form = null, ux = null, home = null, extra = null, txPage = null, assets = null, io = null, back = 'home';
  let db = { accounts: [], categories: [], transactions: [], bills: [], budgets: [], goals: [] }, type = 'expense', editing = null, store;

  const seedRows = () => ({
    accounts: SEED_ACCOUNTS.map((name, i) => ({ name, opening: 0, sort: i })),
    categories: SEED_CATS.map(c => ({ ...c }))
  });

  // Tab lain di browser yang sama memakai penyimpanan yang sama. Sebelum mengubah atau mengirim apa pun,
  // ambil dulu isi terbaru supaya catatan dari tab lain tidak tertimpa atau dianggap dihapus.
  let disk = null, damaged = false;
  const valid = d => !!d && ['accounts', 'categories', 'transactions'].every(k => Array.isArray(d[k]));
  function fresh() {
    let raw = null, d = null;
    try { raw = localStorage.getItem('bukukas'); } catch (e) {}
    if (!raw || raw === disk) return false;
    try { d = JSON.parse(raw); } catch (e) {}
    if (!valid(d)) return false;
    disk = raw; db = d; usePayday(); return true;
  }
  const localStore = {
    async load() {
      let d = null;
      try { disk = localStorage.getItem('bukukas'); d = JSON.parse(disk); } catch (e) {}
      if (disk && !valid(d)) { // data rusak: simpan salinannya, lalu ambil ulang dari Sheets bila tersambung
        d = null; damaged = true;
        try { localStorage.removeItem('bukukas-snapshot'); localStorage.setItem('bukukas-rusak', disk); } catch (e) {}
      }
      if (d) { // lengkapi kategori pada data demo lama tanpa mengubah id
        const RENAME = { 'income:Gaji': 'Salary', 'income:Lainnya': 'Additional Income', 'expense:Lainnya': 'Others' };
        d.categories.forEach(c => { c.name = RENAME[c.kind + ':' + c.name] || c.name; if (c.grp === 'Lainnya') c.grp = 'Others'; });
        d.bills = d.bills || [];
        d.budgets = d.budgets || [];
        d.goals = d.goals || [];
        d.removed = d.removed || []; // kategori bawaan yang sudah diubah atau dihapus
        SEED_CATS.filter(sc => !d.removed.includes(sc.kind + ':' + sc.name)).forEach(sc => {
          const c = d.categories.find(x => x.kind === sc.kind && x.name === sc.name);
          if (c) Object.assign(c, sc); else d.categories.push({ ...sc, id: crypto.randomUUID() });
        });
        return d;
      }
      const s = seedRows(), withId = r => ({ ...r, id: crypto.randomUUID() });
      return { accounts: s.accounts.map(withId), categories: s.categories.map(withId), transactions: [], bills: [], budgets: [], goals: [] };
    },
    persist() { try { const raw = JSON.stringify(db); localStorage.setItem('bukukas', raw); disk = raw; } catch (e) { setTimeout(() => ux && ux.toast(FULL), 50); } if (changed) changed(); },
    async save(t) {
      if (!t.id) t.id = crypto.randomUUID();
      db.transactions = db.transactions.filter(x => x.id !== t.id).concat(t); this.persist();
    },
    async saveCheck(cek) { db.settings = { ...db.settings, cek: { ...cek, t: Date.now() } }; this.persist(); }, // cek saldo mingguan, ikut tersinkron
    async saveMany(list) { db.transactions = db.transactions.concat(list); this.persist(); },
    async removeMany(ids) { const gone = new Set(ids); db.transactions = db.transactions.filter(x => !gone.has(x.id)); this.persist(); },
    async addAccount(a) { a.id = crypto.randomUUID(); db.accounts.push(a); this.persist(); },
    async addCategory(c) { c.id = crypto.randomUUID(); db.categories.push(c); this.persist(); return c.id; },
    async remove(id) { db.transactions = db.transactions.filter(x => x.id !== id); this.persist(); },
    async saveRow(table, row) {
      if (!row.id) row.id = crypto.randomUUID();
      const i = db[table].findIndex(x => x.id === row.id);
      if (i < 0) db[table].push(row); else db[table][i] = row;
      this.persist();
    },
    async removeRow(table, id) {
      db[table] = db[table].filter(x => x.id !== id);
      if (table === 'goals') db.transactions.forEach(t => { if (t.goal_id === id) t.goal_id = null; });
      this.persist();
    },
    async rename(table, id, name) {
      const row = db[table].find(r => r.id === id);
      if (table === 'categories') {
        (db.removed = db.removed || []).push(row.kind + ':' + row.name);
        db.budgets.forEach(b => { if (b.scope === 'category' && b.name === row.name) b.name = name; });
        if (row.grp === row.name && row.kind === 'income') row.grp = name;
      }
      row.name = name; this.persist();
    },
    async drop(table, id, to) {
      const row = db[table].find(r => r.id === id);
      if (table === 'accounts') {
        db.transactions.forEach(t => { if (t.account_id === id) t.account_id = to; if (t.to_account_id === id) t.to_account_id = to; });
        db.transactions = db.transactions.filter(t => !(t.type === 'transfer' && t.account_id === t.to_account_id));
        db.bills.forEach(b => { if (b.account_id === id) b.account_id = to; });
        db.goals.forEach(g => { if (g.account_id === id) g.account_id = to; });
        const target = db.accounts.find(a => a.id === to); if (target) target.opening += row.opening || 0;
      } else {
        db.transactions.forEach(t => { if (t.category_id === id) t.category_id = to; });
        db.bills.forEach(b => { if (b.category_id === id) b.category_id = to; });
        (db.removed = db.removed || []).push(row.kind + ':' + row.name);
        db.budgets = db.budgets.filter(b => !(b.scope === 'category' && b.name === row.name));
      }
      db[table] = db[table].filter(r => r.id !== id); this.persist();
    },
    async saveBill(b) {
      if (!b.id) b.id = crypto.randomUUID();
      db.bills = db.bills.filter(x => x.id !== b.id).concat(b); this.persist();
    },
    async removeBill(id) {
      db.bills = db.bills.filter(x => x.id !== id);
      db.transactions.forEach(t => { if (t.bill_id === id) t.bill_id = t.bill_month = null; }); this.persist();
    }
  };

  Object.keys(localStore).filter(k => k !== 'load' && k !== 'persist').forEach(k => {
    const run = localStore[k]; localStore[k] = async (...a) => { fresh(); return run.apply(localStore, a); };
  });
  localStore.fresh = fresh;

  const opt = (sel, rows) => { // pilihan yang sedang aktif dipertahankan
    const id = sel.value, name = sel.selectedOptions[0] && sel.selectedOptions[0].text;
    sel.replaceChildren(...rows.map(r => new Option(r.name, r.id)));
    const keep = rows.find(r => r.id === id) || rows.find(r => r.name === name); if (keep) sel.value = keep.id;
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls || ''; e.textContent = text || ''; return e; };

  function fillCategories(kind) {
    const list = db.categories.filter(c => c.kind === kind && !c.hidden).sort((a, b) => a.sort - b.sort);
    const used = new Map();
    db.transactions.filter(t => t.type === kind).forEach(t => used.set(t.category_id, (used.get(t.category_id) || 0) + 1));
    const top = [...list].sort((a, b) => (used.get(b.id) || 0) - (used.get(a.id) || 0) || a.sort - b.sort).slice(0, 8);
    const group = (label, rows) => { const g = document.createElement('optgroup'); g.label = label; g.append(...rows.map(c => new Option(c.name, c.id))); return g; };
    const rest = list.filter(c => !top.includes(c)), groups = [...new Set(rest.map(c => c.grp))];
    $('category').replaceChildren(new Option('Pilih kategori', ''), group('Frequent', top), ...groups.map(n => group(n, rest.filter(c => c.grp === n))), new Option('+ Kategori baru', 'new'));
    $('newCatLabel').classList.add('hide');
  }

  // Saran isi cepat dari riwayat: pasangan vendor + kategori yang paling sering, dengan nominal yang biasa
  // Baris bagian teman tidak ikut: itu nama orang, bukan kebiasaan belanja
  function history() {
    return db.transactions.filter(t => !(t.tags || []).includes('teman'));
  };
  function suggest() {
    const box = $('suggest'), q = $('vendor').value.trim().toLowerCase(), typed = Ledger.amountOf($('amount').value);
    const groups = new Map(), rows = !editing && (type === 'expense' || type === 'income') ? history().filter(t => t.type === type && t.vendor) : [], near = rows.filter(t => t.vendor.toLowerCase().includes(q));
    (near.length ? near : rows).forEach(t => { // nama baru: tetap tampilkan yang tersering, supaya form tidak melompat
      const key = t.vendor.toLowerCase() + '|' + t.category_id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    });
    const today_ = new Date(today()).getDay();
    const list = [...groups.values()].map(rows => {
      const amounts = rows.map(t => t.amount).sort((a, b) => a - b), last = rows.reduce((a, b) => b.date > a.date ? b : a);
      const amount = amounts[Math.floor((amounts.length - 1) / 2)];
      // sering dipakai, ditambah sedikit bobot untuk hari yang sama dalam seminggu
      let score = rows.length + rows.filter(t => new Date(t.date).getDay() === today_).length;
      if (typed && Math.abs(amount - typed) <= typed * .25) score += 1000;
      return { last, amount, score };
    }).sort((a, b) => b.score - a.score || b.last.date.localeCompare(a.last.date)).slice(0, 6);
    box.replaceChildren(...list.map(({ last, amount }) => {
      const c = db.categories.find(x => x.id === last.category_id) || {}, b = el('button', 'chip');
      b.type = 'button'; b.append(el('span', '', `${Charts.icon(c.name, c.grp)} ${last.vendor}`), el('span', 'mute', amount.toLocaleString('id-ID')));
      b.onclick = () => {
        $('vendor').value = last.vendor; $('category').value = last.category_id; $('newCatLabel').classList.add('hide');
        if (db.accounts.some(a => a.id === last.account_id)) $('account').value = last.account_id;
        if (!$('amount').value.trim()) $('amount').value = amount.toLocaleString('id-ID');
        plan.hint();
        $('msg').textContent = '';
      };
      return b;
    }));
    $('suggestWrap').classList.toggle('hide', !list.length);
  }

  // Centang talangan: pada pengeluaran "Diganti kantor", pada pemasukan "penggantian dari kantor"
  function claimFields() {
    $('claimWrap').classList.toggle('hide', type !== 'expense' && type !== 'income');
    const friend = !!editing && (editing.tags || []).includes('teman');
    $('claimLabel').textContent = friend ? (type === 'income' ? 'Ini bayaran patungan dari teman' : 'Bagian teman (patungan)') : type === 'income' ? 'Ini penggantian dari kantor' : 'Diganti kantor';
    $('splitOpen').classList.toggle('hide', type !== 'expense' || !!editing);
    $('claimPaidWrap').classList.toggle('hide', !(type === 'expense' && $('claim').checked && editing && !friend));
    // Bagian teman: lunas hanya lewat "Catat pembayaran", supaya uangnya selalu ikut masuk ke saldo
    const owed = friend && type === 'expense' && $('claim').checked, paid = owed && split.paymentOf(editing);
    $('friendPayWrap').classList.toggle('hide', !owed);
    if (owed) {
      $('friendPayInfo').textContent = paid ? `✅ Sudah dibayar ${rp(paid.amount)} ke ${(db.accounts.find(a => a.id === paid.account_id) || {}).name || 'akun'}, ${dmy(paid.date)}`
        : (editing.tags || []).includes('cair') ? 'Ditandai lunas, tapi uang masuknya belum tercatat.' : 'Belum dibayar teman.';
      $('friendPay').classList.toggle('hide', !!paid);
    }
  }
  function setType(t) {
    type = t; $('form').dataset.type = t;
    [...$('types').children].forEach(b => b.classList.toggle('on', b.dataset.t === t));
    document.querySelectorAll('.f-transfer').forEach(e => e.classList.toggle('hide', t !== 'transfer'));
    document.querySelectorAll('.f-save').forEach(e => e.classList.toggle('hide', t !== 'save'));
    document.querySelectorAll('.f-cat').forEach(e => e.classList.toggle('hide', t !== 'expense' && t !== 'income'));
    claimFields();
    $('amtLabel').textContent = t === 'adjust' ? 'Saldo sebenarnya sekarang (Rp)' : 'Nominal (Rp)';
    fillCategories(t);
    if (form) form.defaults();
    suggest();
    if (plan) plan.hint();
  }

  function claimTags() {
    const old = (editing && editing.tags) || [], rest = old.filter(x => x !== 'talangan' && x !== 'ganti' && x !== 'cair' && !x.startsWith('cair:'));
    if (!$('claim').checked) return rest.filter(x => x !== 'teman');
    if (type === 'income') return rest.concat('ganti');
    if (type !== 'expense') return rest;
    // Status bayar bagian teman tidak diubah dari form; diambil dari data terbaru karena bisa berubah lewat sinkron
    if (rest.includes('teman')) return rest.concat('talangan', ((db.transactions.find(x => x.id === editing.id) || editing).tags || []).filter(x => x === 'cair' || x.startsWith('cair:')));
    if (!editing || !$('claimPaid').checked) return rest.concat('talangan');
    const paid = !Ledger.pendingClaims(db.transactions).some(x => x.id === editing.id) && old.find(x => x.startsWith('cair:'));
    return rest.concat('talangan', paid || 'cair');
  }
  let formDay = ''; // tanggal bawaan saat form dikosongkan
  function reset() {
    if (form) form.reset();
    editing = null; $('vendor').value = $('amount').value = $('note').value = $('fee').value = '';
    $('claim').checked = $('claimPaid').checked = false;
    $('date').value = formDay = today(); $('formTitle').textContent = 'New Transaction';
    $('del').classList.add('hide'); $('cancel').classList.add('hide');
    [...$('types').children].forEach(b => b.disabled = false);
    $('feeWrap').classList.remove('gone');
    setType(type === 'adjust' ? 'expense' : type);
  }

  function edit(t) {
    show('add'); reset(); editing = t; setType(t.type); suggest();
    $('date').value = t.date; $('account').value = t.account_id; $('to').value = t.to_account_id || $('to').value;
    $('vendor').value = t.vendor || ''; $('category').value = t.category_id || ''; $('note').value = t.note || '';
    // Penyesuaian diedit sebagai selisih, bukan saldo
    $('amount').value = (t.type === 'save' ? Math.abs(t.amount) : t.amount).toLocaleString('id-ID');
    if (t.type === 'save') { $('goal').value = t.goal_id || ''; $('saveDir').value = t.amount < 0 ? 'out' : 'in'; }
    $('claim').checked = Ledger.isClaim(t); $('claimPaid').checked = t.type === 'expense' && Ledger.isClaim(t) && !Ledger.pendingClaims(db.transactions).some(x => x.id === t.id); claimFields();
    $('feeWrap').classList.add('gone'); plan.hint(); if (t.type === 'adjust') $('amtLabel').textContent = 'Selisih penyesuaian (Rp)';
    [...$('types').children].forEach(b => b.disabled = true);
    $('formTitle').textContent = 'Edit Transaction'; $('del').classList.remove('hide'); $('cancel').classList.remove('hide');
  }

  function txRow(t, opt) { // opt.date === false: tanggal sudah ada di judul hari
    const name = (list, id) => (list.find(x => x.id === id) || {}).name || '';
    const goalName = id => name(db.goals, id) || 'Tabungan';
    const acc = name(db.accounts, t.account_id);
    const title = t.type === 'transfer' ? `${acc} → ${name(db.accounts, t.to_account_id)}`
      : t.type === 'adjust' ? 'Penyesuaian saldo' : t.type === 'save' ? `${t.amount < 0 ? 'Tarik dari' : 'Setor ke'} ${goalName(t.goal_id)}` : (t.vendor || name(db.categories, t.category_id));
    const fundAcc = Ledger.fundAccountId(db.goals);
    const fromFund = t.type === 'expense' && !!fundAcc && t.account_id === fundAcc;
    const sub = [opt && opt.date === false ? '' : t.date.slice(8) + '/' + t.date.slice(5, 7), t.type === 'transfer' ? 'Transfer' : t.type === 'save' ? `Tabungan · ${acc}` : acc, name(db.categories, t.category_id), t.note, fromFund ? 'pakai Dana Darurat' : '', Ledger.isClaim(t) ? (t.tags.includes('teman') ? (t.type === 'income' ? (/^bayar patungan/i.test(t.note || '') ? '' : 'Bayar patungan') : Ledger.friendPending(db.transactions).some(x => x.id === t.id) ? 'Teman: belum bayar' : 'Teman: sudah bayar') : t.type === 'income' ? 'Penggantian' : Ledger.pendingClaims(db.transactions).some(x => x.id === t.id) ? 'Talangan: menunggu' : 'Talangan: diganti') : ''].filter(Boolean).join(' · ');
    const row = el('div', 'row'), left = el('div');
    left.append(el('div', '', title), el('div', 'mute', sub));
    const minus = t.type === 'expense' || t.amount < 0;
    const cls = t.type === 'transfer' || t.type === 'save' ? 'mute' : minus ? 'out' : 'in';
    const c = db.categories.find(x => x.id === t.category_id) || {}, who = el('div', 'who');
    who.append((t.type === 'expense' || t.type === 'income') && Brand.badge(t.vendor) || el('span', 'tile', t.type === 'transfer' ? '🔁' : t.type === 'save' ? '🎯' : t.type === 'adjust' ? '✏️' : Charts.icon(c.name, c.grp)), left);
    row.append(who, el('div', cls + ' num', (t.type === 'transfer' || t.type === 'save' ? '' : minus ? '-' : '+') + rp(Math.abs(t.amount))));
    if (opt && opt.pick) { // mode pilih banyak: ketukan memilih, bukan membuka
      const box = el('input', 'pickBox'), wrap = el('div', 'swipe'), mark = () => { box.checked = opt.pick.has(t.id); row.classList.toggle('picked', box.checked); };
      box.type = 'checkbox'; box.setAttribute('aria-label', `Pilih ${title}, ${rp(Math.abs(t.amount))}`); mark();
      box.onclick = ev => { ev.stopPropagation(); opt.toggle(t.id); mark(); }; row.onclick = () => { opt.toggle(t.id); mark(); };
      row.classList.add('pickRow'); who.prepend(box); wrap.append(row); return wrap;
    }
    row.onclick = () => edit(t); return ux.swipe(row, t);
  }

  function render() {
    const bal = Ledger.balances(db.accounts, db.transactions);
    $('total').textContent = rp(Object.values(bal).reduce((a, b) => a + b, 0));
    const used = db.accounts.filter(a => bal[a.id]);
    // Hanya logo dan total saldo; akun kosong disembunyikan dan dikelola lewat tombol titik tiga
    $('balances').replaceChildren(...[...(used.length ? used : db.accounts)].sort((a, b) => bal[b.id] - bal[a.id]).map(a => {
      const c = el('button', 'card acc'); c.type = 'button'; c.title = a.name; c.setAttribute('aria-label', `${a.name} ${rp(bal[a.id])}`);
      c.onclick = () => openHistory({ account: a.id, range: 'all' });
      const head = el('div', 'accHead'); head.append(Brand.badge(a.name, true)); c.append(head, el('div', 'big', rp(bal[a.id]))); return c;
    }));
    plan.renderReminders();
    claims.renderBanner(); split.renderBanner();
    home.render();
    txPage.render();
    assets.render();
    ux.fitNums();
    ux.count($('total'), 'total');
    $('vendors').replaceChildren(...[...new Set(history().map(t => t.vendor).filter(Boolean))].map(v => new Option(v)));
  }

  let editBill = null;
  function resetBill() {
    editBill = null; $('billForm').reset(); $('billDue').value = today(); $('billMonthly').checked = true;
    $('billTitle').textContent = 'Add Bill'; $('billCal').classList.add('hide'); $('billDel').classList.add('hide'); $('billDel').textContent = 'Hapus tagihan'; $('billCancel').classList.add('hide'); $('billMsg').textContent = '';
    opt($('billCat'), db.categories.filter(c => c.kind === 'expense' && !c.hidden).sort((a, b) => a.name.localeCompare(b.name)));
    opt($('billAcc'), db.accounts);
    $('billCat').value = ''; // dipilih sendiri, supaya tidak salah kategori
  }
  function fillBill(b) {
    resetBill(); editBill = b;
    $('billName').value = b.name; $('billAmount').value = b.amount.toLocaleString('id-ID'); $('billDue').value = b.due; $('billMonthly').checked = b.monthly;
    $('billCat').value = b.category_id; $('billAcc').value = b.account_id;
    $('billCal').href = plan.billCal(b); $('billCal').classList.remove('hide');
    $('billTitle').textContent = 'Edit Bill'; $('billDel').classList.remove('hide'); $('billCancel').classList.remove('hide'); $('billSheet').classList.remove('hide');
  }
  let paying = null;
  function payInfo() {
    const acc = db.accounts.find(x => x.id === $('payAcc').value), v = Ledger.parseAmount($('payAmount').value.trim()) || 0, left = acc ? Ledger.balances(db.accounts, db.transactions)[acc.id] - v : 0;
    $('payAfter').replaceChildren(el('span', 'mute', acc ? `Saldo ${acc.name} setelah bayar` : ''), el('b', 'num' + (left < 0 ? ' out' : ''), rp(left))); $('payGo').textContent = v ? `Bayar ${rp(v)}` : 'Isi nominal';
  }
  function openPay(b, d) {
    paying = { b, d }; opt($('payAcc'), db.accounts); $('payAcc').value = b.account_id; $('payTitle').textContent = `Pay ${b.name}`; $('payDue').textContent = `Jatuh tempo ${dmy(d.date)}`;
    $('payAmount').value = b.amount.toLocaleString('id-ID'); $('payDate').value = today(); $('payErr').textContent = ''; payInfo(); popup('paySheet', true); $('payAcc').dispatchEvent(new Event('change', { bubbles: true }));
  }
  $('payAmount').addEventListener('input', payInfo); $('payAcc').addEventListener('change', payInfo);
  $('payEdit').onclick = () => { popup('paySheet', false); fillBill(paying.b); };
  $('payForm').onsubmit = async ev => {
    ev.preventDefault(); const { b, d } = paying, amount = Ledger.parseAmount($('payAmount').value.trim()); if (!amount || !$('payDate').value) return void ($('payErr').textContent = 'Lengkapi nominal dan tanggal.');
    const id = crypto.randomUUID();
    try { await store.save({ id, date: $('payDate').value, type: 'expense', account_id: $('payAcc').value, to_account_id: null, amount, category_id: b.category_id, vendor: b.name, note: 'Tagihan', bill_id: b.id, bill_month: d.month }); popup('paySheet', false); render(); renderBills(); ux.toast(`${b.name} dibayar · ${rp(amount)}`, async () => { await store.remove(id); setTimeout(renderBills); }); }
    catch (e) { $('payErr').textContent = 'Gagal mencatat: ' + e.message; }
  };
  async function pay(bill, due, btn) { // dua kali ketuk agar tidak tercatat tanpa sengaja
    if (btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.textContent = 'Yakin?'; return; }
    btn.disabled = true;
    try {
      await store.save({ date: today(), type: 'expense', account_id: bill.account_id, to_account_id: null, amount: bill.amount,
        category_id: bill.category_id, vendor: bill.name, note: 'Tagihan', bill_id: bill.id, bill_month: due.month });
      render(); renderBills();
    } catch (e) { btn.disabled = false; $('payMsg').textContent = 'Gagal mencatat: ' + e.message; }
  }
  async function addBill(f) {
    await store.saveBill({ name: f.name.slice(0, 40), amount: f.amount, due: f.due, monthly: true, category_id: f.category_id, account_id: f.account_id });
    renderBills(); ux.toast('Tagihan ditambahkan');
  }
  function renderBills() {
    extra.suggestBills(addBill);
    const now = today(), period = Ledger.periodOf(now, cut()), { start, end } = Ledger.periodRange(period, cut()), until = byPayday ? 'gajian' : 'akhir bulan';
    const nextPay = Ledger.addDays(end, 1), unpaid = [], paid = [];
    db.bills.forEach(b => {
      Ledger.billDues(b, end).forEach(d => {
        const t = db.transactions.find(x => x.bill_id === b.id && x.bill_month === d.month);
        if (!t) unpaid.push({ b, d }); else if (t.date >= start) paid.push({ b, d, t });
      });
      db.transactions.filter(t => t.bill_id === b.id && t.date >= start && t.bill_month > end.slice(0, 7)).forEach(t => paid.push({ b, t }));
    });
    unpaid.sort((x, y) => x.d.date.localeCompare(y.d.date));
    const due = unpaid.reduce((a, x) => a + x.b.amount, 0), saldo = Object.values(Ledger.balances(db.accounts, db.transactions)).reduce((a, b) => a + b, 0);
    const goals = new Set(db.goals.map(g => g.account_id)), bal = Ledger.balances(db.accounts, db.transactions), held = [...goals].reduce((a, id) => a + (bal[id] || 0), 0);
    const done = paid.reduce((a, x) => a + x.t.amount, 0), count = paid.length + unpaid.length, free = saldo - held - due;
    const info = el('div', 'grid split'), stat = (label, value, sub, cls) => { const c = el('div'); c.append(el('div', 'mute', label), el('div', cls || 'big', value), el('div', 'mute', sub)); return c; };
    info.append(stat(byPayday ? 'Gajian berikutnya' : 'Periode berikutnya', dmy(nextPay), `${Ledger.daysBetween(now, nextPay)} hari lagi`), stat('Sisa setelah tagihan', rp(free), held ? 'di luar tabungan' : 'semua akun', 'big' + (free < 0 ? ' out' : '')));
    const meter = el('div', 'meter'), fill = el('i'); fill.style.width = (done + due ? done / (done + due) * 100 : 0) + '%'; meter.append(fill);
    $('billSummary').replaceChildren(el('div', 'mute', `Belum dibayar sampai ${until}`), el('div', 'hero', rp(due)), ...(count ? [meter, el('div', 'mute', `${paid.length} dari ${count} tagihan lunas · ${rp(done)}`)] : []), info);
    const row = (b, sub, cls, amount, right) => {
      const r = el('div', 'bRow'), left = el('div', 'bIn'), tx = el('div', 'bTx'), c = pilih.cat(b.category_id), ic = c ? c.icon() : el('span');
      tx.append(el('div', '', b.name), el('div', cls, sub)); left.append(ic, tx, el('div', 'num', rp(amount))); left.onclick = () => fillBill(b);
      r.append(left, ...(right ? [right] : [])); return r;
    };
    const accName = id => (db.accounts.find(a => a.id === id) || {}).name || '';
    const payBtn = (b, d, text) => { const x = el('button', 'pay', text); x.type = 'button'; x.onclick = () => openPay(b, d); return x; };
    $('billList').replaceChildren(...(unpaid.length ? unpaid.map(({ b, d }) => {
      const n = Ledger.daysBetween(now, d.date);
      return row(b, `${n < 0 ? `Terlambat ${-n} hari` : n ? `${n} hari lagi` : 'Hari ini'} · ${accName(b.account_id)}`, n < 0 ? 'mute out' : n <= 3 ? 'mute soon' : 'mute', b.amount, payBtn(b, d, 'Bayar'));
    }) : [el('p', 'mute', db.bills.length ? `Semua tagihan sampai ${until} sudah dibayar.` : 'Belum ada tagihan. Ketuk + Tagihan.')]));
    const fold = (id, title, note, rows, open) => { const box = $(id), was = box.querySelector('details'), d = el('details'), s = el('summary', '', title); d.open = was ? was.open : open; s.append(el('span', 'mute', note)); d.append(s, ...rows); box.replaceChildren(...(rows.length ? [d] : [])); };
    fold('billPaid', `Paid (${paid.length})`, rp(done), paid.map(({ b, t }) => { const r = row(b, `Dibayar ${dmy(t.date)} · ${accName(t.account_id)}`, 'mute', t.amount, el('div', 'in', '✓')); r.classList.add('done'); return r; }), true);
    const later = [];
    db.bills.forEach(b => {
      const d = Ledger.billDues(b, Ledger.addDays(end, 62)).find(x => x.date > end && !db.transactions.some(t => t.bill_id === b.id && t.bill_month === x.month));
      if (d) later.push({ b, d });
    });
    later.sort((x, y) => x.d.date.localeCompare(y.d.date));
    fold('billLater', `Next Period (${later.length})`, rp(later.reduce((a, x) => a + x.b.amount, 0)), later.map(({ b, d }) => row(b, `${dmy(d.date)} · ${accName(b.account_id)}`, 'mute', b.amount, payBtn(b, d, 'Bayar'))), false);
    $('payday').value = payday;
  }

  let view = 'add', rKind = 'expense', rBy = 'category';
  const monthName = (m, o) => new Date(m + '-15').toLocaleDateString('id-ID', o || { month: 'long', year: 'numeric' });
  const badge = (pct, goodWhenUp) => pct === null ? el('span', 'mute', 'tanpa pembanding')
    : el('span', !pct ? 'mute' : (pct > 0) === goodWhenUp ? 'in' : 'out', (!pct ? '' : pct > 0 ? '↑' : '↓') + Math.abs(pct) + '%');

  let useSample = false; // laporan dengan data contoh
  let lastReport = null; // data yang sedang tampil, dipakai juga untuk PDF
  // Rentang laporan: periode gajian/kalender, atau rentang bebas. Rentang bebas diberi kunci bulan semu
  // supaya hitungan periode yang sama (termasuk pembanding) tetap bisa dipakai.
  const R_RANGES = [['period', 'Periode'], ['7', '7 hari'], ['30', '30 hari'], ['90', '3 bulan'], ['180', '6 bulan'], ['year', 'Tahun ini'], ['all', 'Semua'], ['custom', 'Pilih tanggal']];
  let rRange = 'period', detailAll = false;
  const fullDay = d => new Date(d + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  function reportWindow(data) {
    if (rRange === 'period') {
      const m = $('rMonth').value, prevM = Ledger.shiftMonth(m, -1), now = Ledger.periodRange(m, cut()), prev = Ledger.periodRange(prevM, cut());
      return { custom: false, m, prevM, ...now, prevStart: prev.start, prevEnd: prev.end };
    }
    let start, end = today();
    if (rRange === 'custom') {
      const def = Ledger.periodRange(thisPeriod(), cut());
      start = $('rFrom').value || def.start; end = $('rTo').value || today();
      if (start > end) [start, end] = [end, start];
    } else if (rRange === 'year') start = end.slice(0, 4) + '-01-01';
    else if (rRange === 'all') start = data.transactions.reduce((a, t) => t.date < a ? t.date : a, end);
    else start = Ledger.addDays(end, 1 - Number(rRange));
    const prevEnd = Ledger.addDays(start, -1);
    return { custom: true, m: '9999-02', prevM: '9999-01', start, end, prevStart: Ledger.addDays(prevEnd, -Ledger.daysBetween(start, end)), prevEnd };
  }
  $('rChips').replaceChildren(...R_RANGES.map(([v, name]) => {
    const b = el('button', '', name); b.type = 'button'; b.dataset.v = v;
    b.onclick = () => {
      if (v === 'custom' && rRange !== 'custom') { const w = reportWindow(lastReport ? lastReport.data : db); $('rFrom').value = w.start; $('rTo').value = w.end > today() ? today() : w.end; }
      rRange = v; renderReport();
    };
    return b;
  }));
  $('rFrom').onchange = $('rTo').onchange = () => renderReport();

  // Landscape: bagi bagian laporan ke dua kolom supaya tingginya seimbang (tidak ada pojok kosong)
  const sections = [...$('report').children].flatMap(col => [...col.querySelectorAll(':scope>h2')].map(h => {
    const box = el('div', 'sec'); h.before(box); box.append(h);
    while (box.nextSibling && box.nextSibling.nodeName !== 'H2') box.append(box.nextSibling);
    return box;
  }));
  const FIXED = sections.filter(s => s.querySelector('#movers, #donut')); // tetap di kolom kanan
  function balanceReport() {
    if (window.TAMPILAN_BARU) return; // letaknya diatur tampilan.js
    const [left, right] = $('report').children, free = sections.filter(s => !FIXED.includes(s));
    const place = mask => {
      sections.forEach(s => { const i = free.indexOf(s); (i >= 0 && mask >> i & 1 ? left : right).append(s); });
    };
    const original = () => sections.forEach(s => (['#tips', '#flow', '#calendar', '#weekdays', '#legCur'].some(q => s.querySelector(q)) ? left : right).append(s));
    original();
    if ($('report').classList.contains('hide') || getComputedStyle($('report')).display !== 'grid') return;
    const height = s => s.classList.contains('hide') ? 0 : s.getBoundingClientRect().height;
    const h = free.map(height), base = left.getBoundingClientRect().height - free.reduce((a, s, i) => a + (s.parentElement === left ? h[i] : 0), 0);
    const other = right.getBoundingClientRect().height - free.reduce((a, s, i) => a + (s.parentElement === right ? h[i] : 0), 0);
    let best = 0, gap = Infinity;
    for (let mask = 0; mask < 1 << free.length; mask++) {
      let l = base, r = other;
      h.forEach((v, i) => mask >> i & 1 ? l += v : r += v);
      if (Math.abs(l - r) < gap) { gap = Math.abs(l - r); best = mask; }
    }
    place(best);
  }
  addEventListener('resize', () => requestAnimationFrame(balanceReport));

  // Daftar bulan untuk drilldown: dari transaksi pertama sampai periode berjalan
  function monthOptions(txs, m) {
    const now = thisPeriod(), first = txs.reduce((a, t) => t.period < a ? t.period : a, m < now ? m : now), list = [];
    for (let x = m > now ? m : now; x >= first && list.length < 120; x = Ledger.shiftMonth(x, -1)) list.push(x);
    $('rPick').replaceChildren(...list.map(x => { const o = el('option', '', monthName(x)); o.value = x; return o; }));
    $('rPick').value = m;
  }

  // Rincian satu tanggal di Spending Calendar: tagihan, transaksi, dan tombol catat
  let calPick = '', calAll = '';
  function calDay() {
    const box = $('calDay'), d = calPick; box.classList.toggle('hide', !d || useSample); if (!d || useSample) return void box.replaceChildren();
    const list = db.transactions.filter(t => t.date === d).reverse(), out = Ledger.summaryTxs(db).filter(t => t.date === d && t.type === 'expense').reduce((x, t) => x + t.amount, 0);
    const top = el('div', 'dayTop'); top.append(el('span', '', new Date(d + 'T00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })), el('span', 'num', out ? '-' + rp(out) : ''));
    const bills = Ledger.unpaidBills(db, d).filter(u => u.date === d).map(u => { const l = el('div', 'billLine'), b = el('button', 'mini', 'Buka Bills'); b.type = 'button'; b.onclick = () => show('bills'); l.append(el('span', '', `🔔 ${u.bill.name} ${rp(u.bill.amount)}, belum dibayar`), b); return l; });
    const some = calAll === d ? list : list.slice(0, 5), parts = [top, ...bills, ...some.map(t => txRow(t, { date: false }))];
    if (list.length > some.length) { const b = el('button', '', `Lihat ${list.length - some.length} lagi`); b.type = 'button'; b.onclick = () => { calAll = d; calDay(); }; parts.push(b); }
    if (!list.length && !bills.length) parts.push(el('p', 'mute', d > today() ? 'Belum ada tagihan di tanggal ini.' : 'Tidak ada catatan di tanggal ini.'));
    if (d <= today()) { const b = el('button', '', d === today() ? '+ Catat hari ini' : `+ Catat di ${dmy(d)}`); b.type = 'button'; b.id = 'calAdd'; b.onclick = () => { show('add'); reset(); setType('expense'); $('date').value = d; plan.hint(); form.focus(); }; parts.push(b); }
    box.replaceChildren(...parts);
  }

  function renderReport() {
    const data = !useSample ? db : Charts.sample(db, today().slice(0, 7));
    const win = reportWindow(data), { m, prevM, custom } = win;
    const all = Ledger.summaryTxs(data).map(t => ({ ...t, period: Ledger.periodOf(t.date, cut()) }));
    const txs = !custom ? all : all.map(t => ({ ...t, period: t.date >= win.start && t.date <= win.end ? m : t.date >= win.prevStart && t.date <= win.prevEnd ? prevM : t.period }));
    const rangeFor = x => x === m ? { start: win.start, end: win.end } : x === prevM ? { start: win.prevStart, end: win.prevEnd } : Ledger.periodRange(x, cut());
    [...$('rChips').children].forEach(b => { b.classList.toggle('on', b.dataset.v === rRange); b.setAttribute('aria-pressed', b.dataset.v === rRange); });
    $('rCustom').classList.toggle('hide', rRange !== 'custom');
    $('rPick').classList.toggle('hide', custom); monthOptions(all, m); $('cycle').classList.toggle('hide', custom);
    $('rRange').textContent = custom ? `${fullDay(win.start)} – ${fullDay(win.end)} · ${Ledger.daysBetween(win.start, win.end) + 1} hari` : rangeText(m);
    $('cycle').children[0].textContent = `Gajian (tgl ${payday})`;
    [...$('cycle').children].forEach(x => x.classList.toggle('on', (x.dataset.v === 'pay') === byPayday));
    // Selama periode berjalan, pembandingnya jumlah hari yang sama di periode lalu supaya adil
    const ran = today() >= win.start && today() < win.end ? Ledger.daysBetween(win.start, today()) + 1 : 0, prevCut = ran && Ledger.addDays(rangeFor(prevM).start, ran - 1);
    const fair = ran ? txs.filter(t => t.period !== prevM || t.date <= prevCut) : txs;
    const s = Ledger.monthSummary(txs, m), p = Ledger.monthSummary(fair, prevM), net = s.income - s.expense;
    const short = x => custom ? (x === prevM ? 'sebelumnya' : 'rentang ini') : monthName(x, { month: 'short' });
    $('sampleBtn').textContent = useSample ? 'Kembali ke data saya' : 'Lihat dengan data contoh';
    $('sampleNote').textContent = 'DATA CONTOH, bukan transaksi Anda. Tidak disimpan.';
    $('sampleBtn').classList.toggle('hide', !useSample && (db.transactions.some(t => t.demo) || db.transactions.length >= 20));
    $('sampleNote').classList.toggle('hide', !useSample);

    const stat = (label, now, prev, goodUp, cls) => {
      const c = el('div'), d = el('div', 'mute'); d.append(badge(Ledger.change(now, prev), goodUp), prev ? ` vs ${ran ? ran + ' hari ' : ''}${short(prevM)}` : '');
      c.append(el('div', 'mute', label), el('div', cls, rp(now)), d); return c;
    };
    const hero = stat(custom ? 'Pengeluaran di rentang ini' : 'Pengeluaran ' + monthName(m), s.expense, p.expense, false, 'hero');
    const pair = el('div', 'grid split');
    const savedNow = txs.filter(t => t.type === 'save' && t.period === m).reduce((x, t) => x + t.amount, 0);
    pair.append(stat('Pemasukan', s.income, p.income, true, 'big'), stat('Selisih', net, p.income - p.expense, true, 'big' + (net < 0 ? ' out' : '')));
    // Selisih bisa mendekati nol atau minus, jadi persentasenya menyesatkan: pakai nominal
    const gapNow = net - (p.income - p.expense);
    pair.lastChild.lastChild.textContent = p.income || p.expense ? `${gapNow < 0 ? 'turun' : 'naik'} ${rp(Math.abs(gapNow))} vs ${ran ? ran + ' hari ' : ''}${short(prevM)}` : '';
    const used = s.income ? Math.round(s.expense / s.income * 100) : null;
    const meter = el('div', 'meter'), bar = el('i', used > 100 ? 'over' : ''); bar.style.width = Math.min(used || 0, 100) + '%'; meter.append(bar);
    const note = el('div', 'mute', used === null ? 'Belum ada pemasukan di periode ini.' : used > 100 ? `⚠️ Pengeluaran ${used}% dari pemasukan` : `${used}% dari pemasukan sudah terpakai`);
    const savedLine = el('div', 'mute', savedNow ? `🎯 ${savedNow > 0 ? 'Ditabung' : 'Diambil dari tabungan'} ${rp(Math.abs(savedNow))} (tidak dihitung pengeluaran)` : '');
    $('cards').replaceChildren(hero, meter, note, pair, savedLine);
    ux.count($('cards').querySelector('.hero'), 'hero');

    // Akumulasi harian
    const running = month => {
      const { start, end } = rangeFor(month);
      const mine = txs.filter(t => t.type === 'expense' && t.period === month);
      if (!mine.length) return [];
      const lastTx = mine.reduce((x, t) => t.date > x ? t.date : x, start);
      const stop = end < today() ? end : today() > lastTx && today() >= start ? today() : lastTx;
      let sum = 0;
      return Array.from({ length: Ledger.daysBetween(start, stop) + 1 }, (_, i) => {
        const d = Ledger.addDays(start, i);
        return sum += mine.filter(t => t.date === d).reduce((x, t) => x + t.amount, 0);
      });
    };
    const range = rangeFor(m), dayLabel = i => dmy(Ledger.addDays(range.start, i));
    $('legPrev').textContent = short(prevM); $('legCur').textContent = short(m);

    const { start, end } = rangeFor(m);
    if (calPick && (calPick < start || calPick > end)) calPick = '';
    const dueDays = useSample ? [] : Ledger.unpaidBills(db, end).map(u => u.date);
    Charts.calendar($('calendar'), $('calRead'), Array.from({ length: Ledger.daysBetween(start, end) + 1 }, (_, i) => {
      const date = Ledger.addDays(start, i), mine = txs.filter(t => t.type === 'expense' && t.date === date);
      return { date, label: dmy(date), count: mine.length, total: mine.reduce((x, t) => x + t.amount, 0), future: date > today(), due: dueDays.includes(date) };
    }), rp, calPick, date => { calPick = date; calDay(); });
    calDay();
    const long = Ledger.daysBetween(win.start, win.end) > 92; // kalender hanya untuk rentang pendek
    const calCard = $('calendar').parentElement; calCard.classList.toggle('hide', long); calCard.previousElementSibling.classList.toggle('hide', long); calCard.parentElement.classList.toggle('hide', long);
    const cat = id => data.categories.find(c => c.id === id) || {};
    // "Rutin" = tanpa sewa dan dana darurat, supaya rata-rata harian tidak melonjak karena pos sekali sebulan
    const routine = t => t.type === 'expense' && !['Rent', 'Emergency Fund'].includes(cat(t.category_id).name);
    const length = Ledger.daysBetween(start, end) + 1, now = today();
    const elapsed = now > end ? length : now < start ? 0 : Ledger.daysBetween(start, now) + 1, left = length - elapsed;
    const spentDays = Array.from({ length: elapsed }, (_, i) => Ledger.addDays(start, i));
    const routineSum = txs.filter(t => t.period === m && routine(t)).reduce((x, t) => x + t.amount, 0), steady = Ledger.steadyDaily(data, txs.filter(t => t.period === m && t.type === 'expense'), elapsed, start), avg = steady.daily;
    // Proyeksi: tagihan dihitung sendiri, jadi pembayaran tagihan tidak ikut dirata-rata
    const guess = Ledger.forecast(useSample ? { ...data, bills: [] } : data, txs.filter(t => t.period === m && t.type === 'expense'), now, start, end);
    const tile = (icon, label, value, note, warn) => { const c = el('div', 'card kpi' + (warn ? ' warn' : '')); c.append(el('div', 'mute', `${icon} ${label}`), el('div', 'big', value), el('div', 'mute', note)); return c; };
    const tiles = [tile('📆', 'Rutin per hari', rp(Math.round(avg)), steady.big.length ? `tanpa ${steady.big.length} belanja besar sekali` : 'tanpa sewa & dana darurat')];
    // Jatah harian memakai rumus yang sama dengan Beranda, hari ini ikut dihitung
    const safeInfo = Ledger.safeDaily(useSample ? { ...data, budgets: [], bills: [] } : data, s.expense, now, start, end), { budget: cap, rest: capLeft, perDay: safe, left: daysLeft } = safeInfo;
    if (!custom && left > 0 && elapsed) {
      tiles.push(tile('🔮', 'Perkiraan akhir', rp(guess.total), `${left} hari lagi${safeInfo.allBills ? ', termasuk tagihan' : ''}`),
        tile(safe > 0 ? '🟢' : '⚠️', 'Aman per hari', rp(safe), safe > 0 ? `setelah tabungan & tagihan, sampai ${dmy(end)}` : cap && capLeft <= 0 ? 'pengeluaran melebihi anggaran' : 'habis untuk tabungan & tagihan', safe <= 0));
    }
    // Spending Pace: batas anggaran dan perkiraan sampai akhir periode
    const cur = running(m), live = !custom && left > 0 && elapsed > 0 && cur.length === elapsed, capNow = custom || useSample ? null : Ledger.spendCap(db.budgets);
    const outside = capNow && capNow.parts ? safeInfo.outside : 0, limit = capNow ? capNow.amount + outside : 0; // garisnya memuat semua pengeluaran, jadi batasnya ikut ditambah
    let sum = cur.at(-1) || 0; const dues = live && !useSample ? Ledger.unpaidBills(db, end) : [];
    const ahead = live ? Array.from({ length: left }, (_, i) => { const d = Ledger.addDays(now, i + 1); return sum += guess.daily + dues.filter(u => u.date === d || (!i && u.date < d)).reduce((x, u) => x + u.bill.amount, 0); }) : [];
    Charts.cumulative($('daily'), $('dailyRead'), cur, running(prevM), length, [short(m), short(prevM)], rp, dayLabel, { cap: limit, plan: ahead });
    $('legPlan').classList.toggle('hide', !live); $('legCap').classList.toggle('hide', !limit);
    const cross = limit && cur.at(-1) <= limit ? ahead.findIndex(v => v > limit) : -1;
    $('paceNote').textContent = !live ? '' : `Dengan laju ini, sampai ${dmy(end)} keluar sekitar ${rp(guess.total)}` + (!limit ? '.' : cur.at(-1) > limit ? `. Batas ${rp(limit)} sudah terlewati.` : cross >= 0 ? `, lewat ${rp(guess.total - limit)} dari batas. Batas terlewati sekitar ${dmy(Ledger.addDays(now, cross + 1))}.` : `, masih ${rp(limit - guess.total)} di bawah batas.`) + (live && outside ? ` Batas ditambah ${rp(outside)} untuk tabungan yang tercatat sebagai pengeluaran.` : '') + (live && elapsed < 3 ? ` Masih kasar, baru ${elapsed} hari.` : '');
    tiles.push(tile('🌱', 'Hari tanpa belanja', `${spentDays.filter(d => !txs.some(t => t.type === 'expense' && t.date === d)).length} hari`, `dari ${elapsed} hari berjalan`));
    $('kpis').replaceChildren(...tiles);
    const showSafe = !custom && left > 0 && elapsed; $('safeBox').classList.toggle('hide', !showSafe);
    if (showSafe) $('safeRows').replaceChildren(...SafeInfo(safeInfo, data.goals, { el, rp }));

    const sums = Array(7).fill(0), counts = Array(7).fill(0);
    spentDays.forEach(d => {
      const w = (new Date(d + 'T00:00').getDay() + 6) % 7; counts[w]++;
      sums[w] += txs.filter(t => t.date === d && routine(t)).reduce((x, t) => x + t.amount, 0);
    });
    Charts.weekdays($('weekdays'), $('wdRead'), sums.map((v, i) => counts[i] ? v / counts[i] : 0), rp, counts);

    // Bandingkan dengan jumlah hari yang sama di periode lalu agar adil
    const prevStart = rangeFor(prevM).start, prevUntil = Ledger.addDays(prevStart, Math.max(elapsed, 1) - 1);
    const byGroup = (month, until) => txs.filter(t => t.type === 'expense' && t.period === month && (!until || t.date <= until))
      .reduce((o, t) => { const g = cat(t.category_id).grp || 'Others'; o[g] = (o[g] || 0) + t.amount; return o; }, {});
    const nowG = byGroup(m), prevG = byGroup(prevM, left > 0 ? prevUntil : null);
    const moves = Object.keys(prevG).length ? [...new Set([...Object.keys(nowG), ...Object.keys(prevG)])]
      .map(name => ({ name, icon: Charts.icon(name, name), delta: (nowG[name] || 0) - (prevG[name] || 0) }))
      .filter(r => r.delta).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 6) : [];
    Charts.movers($('movers'), moves, rp);
    $('moversNote').textContent = !Object.keys(prevG).length ? 'Belum ada data periode lalu untuk dibandingkan.' : !moves.length ? 'Sama dengan periode lalu.'
      : left > 0 ? `Dibanding ${elapsed} hari pertama periode ${monthName(prevM, { month: 'long' })}` : custom ? `Dibanding ${length} hari sebelumnya` : `Dibanding periode ${monthName(prevM, { month: 'long' })}`;
    // Rekomendasi berbasis aturan (bukan AI), paling mendesak dulu
    const tips = [], margin = s.income - s.expense, ongoing = left > 0;
    const round = v => rp(Math.round(v / 1000) * 1000);
    if (s.income && margin < 0) tips.push(['⚠️', `Pengeluaran sudah ${rp(-margin)} di atas pemasukan. Tunda belanja yang bisa menunggu${ongoing ? ` sampai ${byPayday ? 'gajian' : 'akhir bulan'}` : ''}.`]);
    else if (ongoing && elapsed && safe > 0) {
      tips.push(safe < avg ? ['⚠️', `Rem belanja: batasi ${round(safe)} per hari sampai ${byPayday ? 'gajian' : 'akhir bulan'}. Rata-rata rutin Anda ${round(avg)}.`]
        : ['✅', `Masih aman. Jaga di bawah ${round(safe)} per hari sampai ${byPayday ? 'gajian' : 'akhir bulan'} (${daysLeft} hari termasuk hari ini).`]);
    }
    const sums_ = {};
    txs.filter(t => t.period === m && routine(t)).forEach(t => { const n = cat(t.category_id).name; sums_[n] = (sums_[n] || 0) + t.amount; });
    const [top] = Object.entries(sums_).sort((a, b) => b[1] - a[1]);
    if (top && routineSum) tips.push(['✂️', `${top[0]} adalah belanja rutin terbesar (${rp(top[1])}). Kalau dikurangi 20%, hemat sekitar ${round(top[1] * .2)}.`]);
    const up = moves.find(r => r.delta >= 100000);
    if (up) tips.push(['📈', `${up.name} naik ${rp(up.delta)} dibanding periode lalu. Cek rinciannya di bawah.`]);
    const linked = new Set(db.goals.map(g => g.account_id).filter(Boolean)); // transfer ke akun dana darurat juga menabung
    const saved = txs.filter(t => t.period === m).reduce((x, t) => x + (t.type === 'save' ? t.amount : t.type === 'transfer' ? (linked.has(t.to_account_id) ? t.amount : 0) - (linked.has(t.account_id) ? t.amount : 0) : 0), 0);
    if (saved > 0) tips.push(['🛟', `${rp(saved)} masuk tabungan periode ini. Pertahankan.`]);
    else if (saved < 0) tips.push(['🛟', `Tabungan terpakai ${rp(-saved)} periode ini. Rencanakan untuk mengisinya lagi.`]);
    else if (s.income) tips.push(['🛟', `Belum ada setoran dana darurat di periode ini. 10% dari pemasukan sekitar ${round(s.income * .1)}.`]);
    let gap = 0, longest = 0, gapEnd = '';
    spentDays.forEach(d => { gap = txs.some(t => t.date === d) ? 0 : gap + 1; if (gap > longest) { longest = gap; gapEnd = d; } });
    if (longest >= 4 && txs.some(t => t.period === m)) tips.push(['📝', `Tidak ada catatan ${dmy(Ledger.addDays(gapEnd, 1 - longest))} – ${dmy(gapEnd)}. Lengkapi kalau ada yang terlewat.`]);
    extra.flow(txs, data.categories, m);
    $('tips').replaceChildren(...(tips.length && txs.some(t => t.period === m) ? tips.slice(0, 5).map(([icon, text]) => {
      const row = el('div', 'tip'); row.append(el('span', 'tile', icon), el('div', '', text)); return row;
    }) : [el('p', 'mute', 'Rekomendasi muncul setelah ada transaksi di periode ini.')]));
    const keyOf = { category: t => cat(t.category_id).grp || 'Others', account: t => (data.accounts.find(a => a.id === t.account_id) || {}).name,
      vendor: t => t.vendor || '(tanpa vendor)' }[rBy];
    const b = Ledger.breakdown(fair, m, rKind, keyOf);
    [...$('by').children].forEach(x => x.classList.toggle('on', x.dataset.v === rBy));
    [...$('kind').children].forEach(x => x.classList.toggle('on', x.dataset.v === rKind));

    $('insight').textContent = b.rows.length
      ? `${rKind === 'expense' ? 'Pengeluaran' : 'Pemasukan'} terbesar: ${b.rows[0].key}, ${rp(b.rows[0].amount)} (${Math.round(b.rows[0].share * 100)}%).` + (net < 0 ? ' Pengeluaran periode ini melebihi pemasukan.' : '')
      : 'Belum ada transaksi di periode ini.';

    // 5 irisan teratas berwarna, sisanya digabung abu-abu
    const color = i => i < 5 ? `var(--c${i + 1})` : 'var(--other)';
    const slices = b.rows.slice(0, 5).map((r, i) => ({ share: r.share, color: color(i), label: `${r.key} ${rp(r.amount)}`, name: r.key, value: 'Rp' + Charts.short(r.amount) }));
    const rest = b.rows.slice(5).reduce((x, r) => x + r.share, 0);
    if (rest) slices.push({ share: rest, color: 'var(--other)', label: 'Sisanya', name: 'Sisanya', value: 'Rp' + Charts.short(Math.round(rest * b.total)) });
    $('sliceBox').replaceChildren();
    const pickSlice = i => { // ketuk irisan: tampilkan transaksinya tepat di bawah grafik
      if (i === null) return $('sliceBox').replaceChildren();
      const keys = i < 5 ? [b.rows[i].key] : b.rows.slice(5).map(r => r.key);
      const mine = txs.filter(t => t.type === rKind && t.period === m && keys.includes(keyOf(t))).sort((x, y) => y.date.localeCompare(x.date));
      const card = el('div', 'card'), head = el('div', 'line');
      head.append(el('b', '', i < 5 ? b.rows[i].key : 'Sisanya'), el('b', 'num', rp(mine.reduce((x, t) => x + t.amount, 0))));
      card.append(head, el('div', 'mute', `${mine.length} transaksi`), ...mine.map(t => {
        const line = el('div', 'row'), left = el('div');
        left.append(el('div', '', t.vendor || cat(t.category_id).name || '-'), el('div', 'mute', `${dmy(t.date)} · ${cat(t.category_id).name || ''} · ${(data.accounts.find(a => a.id === t.account_id) || {}).name || ''}`));
        line.append(left, el('div', 'num', rp(t.amount)));
        if (!useSample) line.onclick = () => edit(db.transactions.find(x => x.id === t.id)); else line.style.cursor = 'default';
        return line;
      }));
      $('sliceBox').replaceChildren(card); card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    Charts.donut($('donut'), slices, 'Rp' + Charts.short(b.total), pickSlice);
    lastReport = { ...win, data, txs, all, trendM: custom ? Ledger.periodOf(win.end > today() ? today() : win.end, cut()) : m, sample: useSample };

    // Ringkas: 5 kelompok teratas, sisanya dibuka lewat tombol
    $('detail').replaceChildren(...b.rows.slice(0, detailAll ? undefined : 5).map((r, i) => {
      const d = document.createElement('details'), sum = document.createElement('summary'), top = el('div', 'line'), track = el('div', 'track'), fill = el('i');
      const name = el('div', 'who'), tile = el('span', 'tile', rBy === 'account' ? '💳' : rBy === 'vendor' ? '🏪' : Charts.icon(r.key, r.key));
      tile.style.setProperty('--tint', color(i)); name.append(tile, r.key);
      top.append(name, el('div', 'num', rp(r.amount)));
      fill.style.width = r.amount / b.rows[0].amount * 100 + '%'; fill.style.background = color(i); track.append(fill);
      const info = el('div', 'mute', Math.round(r.share * 100) + '% · '); info.append(badge(r.change, rKind === 'income'));
      sum.className = 'bar'; sum.append(top, track, info); d.append(sum);
      txs.filter(t => t.type === rKind && t.period === m && keyOf(t) === r.key).sort((x, y) => y.date.localeCompare(x.date))
        .forEach(t => { const line = el('div', 'row sub'); line.append(el('div', 'mute', `${t.date.slice(8)}/${t.date.slice(5, 7)} · ${cat(t.category_id).name}${t.vendor ? ' · ' + t.vendor : ''}`), el('div', 'mute', rp(t.amount))); d.append(line); });
      return d;
    }));

    if (b.rows.length > 5) {
      const more = el('button', '', detailAll ? 'Ringkas lagi' : `Tampilkan semua (${b.rows.length})`); more.id = 'detailMore'; more.type = 'button';
      more.onclick = () => { detailAll = !detailAll; renderReport(); };
      $('detail').append(more);
    }

    requestAnimationFrame(balanceReport);
    const big = txs.filter(t => t.type === rKind && t.period === m).sort((x, y) => y.amount - x.amount).slice(0, 5);
    $('biggest').replaceChildren(...(big.length ? big.map((t, i) => {
      const line = el('div', 'row'), who = el('div', 'who'), c = cat(t.category_id), left = el('div');
      left.append(el('div', '', t.vendor || c.name), el('div', 'mute', `${dmy(t.date)} · ${c.name}`));
      who.append(el('span', 'tile', Charts.icon(c.name, c.grp)), left); line.append(who, el('div', 'num', rp(t.amount))); return line;
    }) : [el('p', 'mute', '-')]));

    const last = lastReport.trendM, t6 = Ledger.monthSummary(all, last);
    const months = [5, 4, 3, 2, 1, 0].map(n => Ledger.shiftMonth(last, -n));
    Charts.trend($('trend'), months.map(x => ({ m: x, ...Ledger.monthSummary(all, x) })), last, x => monthName(x, { month: 'short' }), x => { rRange = 'period'; $('rMonth').value = x; renderReport(); }, rp);
    $('trendRead').textContent = `${monthName(last)}: masuk ${rp(t6.income)}, keluar ${rp(t6.expense)}`;
  }

  let page = '', popping = false;
  addEventListener('popstate', ev => {
    if (window.skipPop) return void (window.skipPop = false); // langkah riwayat milik lembar yang baru ditutup
    if (!page) return;
    if (window.closeTopSheet && window.closeTopSheet()) return; // lembar yang terbuka ditutup dulu (langkahnya diatur di shell.js)
    popping = true; show((ev.state && ev.state.v) || 'home'); popping = false;
  });
  function show(v) {
    if (v === 'add' && view !== 'add') back = view || 'home';
    if (v !== 'add' && view === 'add' && editing) reset();
    view = v;
    // Tombol kembali browser: satu langkah per halaman
    if (v !== 'add' && v !== page) { if (!popping) try { window.history[page ? 'pushState' : 'replaceState']({ v }, ''); } catch (e) {} page = v; }
    if (v !== 'history' && v !== 'add' && txPage) txPage.stopPick();
    if (v !== 'add') [...$('nav').children].forEach(x => x.classList.toggle('on', x.dataset.v === v));
    $('nav').classList.remove('hide');
    $('app').classList.toggle('hide', v !== 'add'); document.body.classList.toggle('modal', v === 'add');
    if (v === 'add') { if (ux) ux.fab(); return void ($('app').querySelector('.catatInfo').scrollTop = 0); }
    for (const [id, name] of [['home', 'home'], ['history', 'history'], ['bills', 'bills'], ['budget', 'budget'], ['report', 'report'], ['assets', 'assets'], ['settings', 'settings']]) $(id).classList.toggle('hide', v !== name);
    if (v === 'budget') { plan.fillScopes(); plan.resetGoal(); plan.renderBudgets(); plan.renderGoals(); $('ruleMsg').textContent = ''; extra.setupRule(plan.renderBudgets); }
    if (v === 'report') { $('pdfMsg').textContent = ''; renderReport(); }
    if (v === 'bills') { resetBill(); renderBills(); }
    if (['home', 'history', 'assets', 'settings'].includes(v) && home) { if (v === 'assets') assets.close(); if (v === 'settings') $('payday').value = payday; render(); }
    if (ux) { ux.fab(); ux.fitNums(); }
    fitDock();
    if (v === 'home' && home) home.fit();
    if (v === 'assets' && assets) assets.auto();
    if (!returning) { scrollTo(0, 0); document.body.classList.remove('navgone'); }
  }
  // Tinggi dock dipakai beranda dan toast
  const fitDock = () => document.documentElement.style.setProperty('--dock', $('dock').offsetHeight + 6 + 'px');
  addEventListener('resize', fitDock);
  let returning = false; // menutup form tidak menggulung halaman di belakangnya
  const leaveForm = () => { if (view !== 'add') return; returning = true; show(back === 'add' ? 'home' : back); returning = false; };
  const closeForm = () => { if (editing) reset(); $('msg').textContent = ''; leaveForm(); };
  $('formClose').onclick = closeForm;
  $('app').onclick = ev => { if (ev.target === $('app')) closeForm(); };
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && view === 'add') closeForm(); });
  const openHistory = preset => { txPage.open(preset); show('history'); };
  $('accManage').onclick = () => show('settings');
  const portrait = matchMedia('(orientation:portrait)');
  $('settingsBtn').onclick = () => show('settings');
  $('bellBtn').onclick = () => { closePops('quickMenu'); $('quickMenu').classList.toggle('hide'); };
  // Portrait: privasi dan pengaturan pindah ke header; landscape: kembali ke dock
  const closePops = except => {
    ['timePop', 'rTimePop', 'quickMenu'].forEach(id => { if (id !== except) $(id).classList.add('hide'); });
  };
  // Rentang, filter, dan unduh selalu di panel atas; privasi dan pengaturan pindah ke dock saat landscape
  $('rTimeBtn').after($('filterBtn'), $('txCsv'), $('pdfBtn'));
  $('timePop').append($('rangeChips'), $('customRange'));
  $('rTimePop').append($('rChips'), $('rCustom'), $('cycle'));
  const placeButtons = () => {
    if (portrait.matches) $('headBtns').append($('privacy'), $('settingsBtn'));
    else { $('actions').prepend($('privacy')); $('actions').append($('settingsBtn')); document.body.classList.remove('navgone'); }
    closePops(); fitDock();
  };
  $('timeBtn').onclick = () => { closePops('timePop'); $('timePop').classList.toggle('hide'); };
  $('rTimeBtn').onclick = () => { closePops('rTimePop'); $('rTimePop').classList.toggle('hide'); };
  // Memilih rentang (selain atur sendiri) langsung menutup pop-up
  ['rangeChips', 'rChips'].forEach(id => $(id).addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (b && b.dataset.v !== 'custom') closePops();
  }));
  portrait.addEventListener('change', placeButtons);
  placeButtons();
  let lastY = 0;
  addEventListener('scroll', () => {
    const y = Math.max(0, Math.min(scrollY, document.documentElement.scrollHeight - innerHeight));
    if (y > 8 && Math.abs(y - lastY) < 8) return;
    document.body.classList.toggle('navgone', portrait.matches && y > 8 && y > lastY);
    lastY = y;
  }, { passive: true });
  // composedPath: isi pop-up bisa digambar ulang saat diklik
  const POPS = { quickMenu: 'bellBtn', timePop: 'timeBtn', rTimePop: 'rTimeBtn' };
  document.addEventListener('click', ev => {
    const path = ev.composedPath(), open = Object.keys(POPS).find(id => path.includes($(id)) || path.includes($(POPS[id])));
    closePops(open);
  });
  $('nav').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.v === 'history') txPage.open({}); show(b.dataset.v); };
  $('by').onclick = e => { if (e.target.dataset.v) { rBy = e.target.dataset.v; renderReport(); } };
  $('kind').onclick = e => { if (e.target.dataset.v) { rKind = e.target.dataset.v; renderReport(); } };
  $('rMonth').onchange = () => { if (!$('rMonth').value) $('rMonth').value = thisPeriod(); renderReport(); };
  $('rPick').onchange = () => { $('rMonth').value = $('rPick').value; renderReport(); };
  $('prev').onclick = () => { $('rMonth').value = Ledger.shiftMonth($('rMonth').value, -1); renderReport(); };
  $('next').onclick = () => { $('rMonth').value = Ledger.shiftMonth($('rMonth').value, 1); renderReport(); };
  $('sampleBtn').onclick = () => { useSample = !useSample; if (useSample) $('rMonth').value = thisPeriod(); renderReport(); };
  $('category').onchange = () => $('newCatLabel').classList.toggle('hide', $('category').value !== 'new');

  const toggleAcc = open => { $('accForm').reset(); $('accMsg').textContent = ''; $('accForm').classList.toggle('hide', !open); $('showAcc').classList.toggle('hide', open); };
  $('showAcc').onclick = () => toggleAcc(true);
  $('accCancel').onclick = () => toggleAcc(false);
  $('accForm').onsubmit = async ev => {
    ev.preventDefault();
    const name = $('accName').value.trim(), opening = Ledger.parseAmount($('accOpening').value.trim() || '0');
    if (!name) return void ($('accMsg').textContent = 'Isi nama akun.');
    if (db.accounts.some(a => a.name.toLowerCase() === name.toLowerCase())) return void ($('accMsg').textContent = 'Nama akun sudah ada.');
    if (opening === null) return void ($('accMsg').textContent = 'Saldo awal tidak valid. Contoh: 25000 atau 25.000');
    const btn = ev.submitter; btn.disabled = true;
    try {
      await store.addAccount({ name, opening, sort: Math.max(0, ...db.accounts.map(a => a.sort || 0)) + 1 });
      const from = $('account').value, to = $('to').value;
      opt($('account'), db.accounts); opt($('to'), db.accounts); $('account').value = from; $('to').value = to;
      toggleAcc(false); render();
    } catch (e) { $('accMsg').textContent = 'Gagal menyimpan: ' + e.message; }
    finally { btn.disabled = false; }
  };

  $('cycle').onclick = e => {
    if (!e.target.dataset.v) return;
    byPayday = e.target.dataset.v === 'pay';
    try { localStorage.setItem('bukukas-calendar', byPayday ? '0' : '1'); } catch (x) {}
    $('rMonth').value = thisPeriod(); renderReport();
  };
  $('payday').onchange = () => {
    payday = Math.min(31, Math.max(1, Math.round(Number($('payday').value)) || 30));
    try { localStorage.setItem('bukukas-payday', payday); } catch (x) {}
    const picked = payday; fresh(); payday = picked; db.settings = { ...db.settings, payday, t: Date.now() }; store.persist();
    try { localStorage.setItem('bukukas-payday', payday); } catch (x) {}
    $('rMonth').value = thisPeriod(); renderBills(); render();
  };
  // Form Bills dan Budget tampil sebagai pop-up
  const popup = (id, on) => $(id).classList.toggle('hide', !on);
  $('billAdd').onclick = () => { resetBill(); popup('billSheet', true); };
  $('budgetAdd').onclick = () => { $('budgetMsg').textContent = ''; popup('budgetSheet', true); };
  $('ruleAdd').onclick = () => { $('ruleMsg').textContent = ''; popup('ruleSheet', true); };
  $('goalAdd').onclick = () => { plan.resetGoal(); popup('goalSheet', true); };
  document.querySelectorAll('.formSheet').forEach(s => s.addEventListener('click', ev => { if (ev.target === s || ev.target.closest('[data-close]')) s.classList.add('hide'); }));
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') document.querySelectorAll('.formSheet').forEach(s => s.classList.add('hide')); });
  $('billCancel').onclick = () => { resetBill(); popup('billSheet', false); };
  $('billDel').onclick = async () => {
    if ($('billDel').textContent === 'Hapus tagihan') return void ($('billDel').textContent = 'Ketuk lagi untuk menghapus');
    try { await store.removeBill(editBill.id); resetBill(); popup('billSheet', false); renderBills(); ux.toast('Tagihan dihapus'); } catch (e) { $('billMsg').textContent = 'Gagal menghapus: ' + e.message; }
  };
  $('billForm').onsubmit = async ev => {
    ev.preventDefault();
    const name = $('billName').value.trim(), amount = Ledger.parseAmount($('billAmount').value.trim());
    if (!name) return void ($('billMsg').textContent = 'Isi nama tagihan.');
    if (!amount) return void ($('billMsg').textContent = 'Nominal tidak valid. Contoh: 25000 atau 25.000');
    if (!$('billCat').value) return void ($('billMsg').textContent = 'Pilih kategori dulu.');
    const b = { name, amount, due: $('billDue').value, monthly: $('billMonthly').checked, category_id: $('billCat').value, account_id: $('billAcc').value };
    if (editBill) b.id = editBill.id;
    const btn = ev.submitter; btn.disabled = true;
    try { await store.saveBill(b); resetBill(); popup('billSheet', false); renderBills(); ux.toast('Tagihan tersimpan'); }
    catch (e) { $('billMsg').textContent = 'Gagal menyimpan: ' + e.message; }
    finally { btn.disabled = false; }
  };

  $('category').addEventListener('change', () => plan.hint());
  $('date').addEventListener('change', () => plan.hint());
  $('account').addEventListener('change', () => plan.hint());
  async function start() {
    db = await store.load(); usePayday();
    plan = Plan({ row: t => txRow(t), toast: (text, undo) => ux.toast(text, undo), $, el, rp, today, cut, history, checkDue: () => checkDue(), openCheck: () => openCheck(), openBills: () => show('bills'), db: () => db, store: () => store, type: () => type, editingId: () => editing && editing.id,
      refresh: () => render(),
      fill: f => {
        show('add'); reset(); setType(f.type); $('date').value = f.date; $('vendor').value = f.vendor; $('amount').value = f.amount.toLocaleString('id-ID');
        if (f.account_id) $('account').value = f.account_id;
        if (f.category_id) $('category').value = f.category_id;
        suggest(); plan.hint();
      } });
    plan.fillScopes();
    pilih = Pilih({ $, el, db: () => db });
    [['account', 'Account'], ['splitAcc', 'Paid From'], ['oweAcc', 'Received In'], ['claimAccount', 'Received In'], ['billAcc', 'Paid From'], ['payAcc', 'Paid From'], ['goalAccount', 'Linked Account'], ['ioAccount', 'Account'], ['fAccount', 'Filter Account', true]].forEach(([id, title, none]) => pilih.account($(id), title, none));
    // Tagihan: yang tersering dari catatan pembayaran tagihan, lalu kelompok tagihan
    pilih.attach($('billCat'), { title: 'Bill Category', item: pilih.cat, freq: true, top: list => pilih.often(list, t => t.type !== 'expense' ? 0 : t.bill_id ? 1000 : (db.categories.find(c => c.id === t.category_id) || {}).grp === 'Bills & Utilities' ? 100 : .001, x => x.group === 'Bills & Utilities' ? 50 : 0) });
    const spendGroups = () => { const n = {}; db.transactions.forEach(t => { const c = t.type === 'expense' && db.categories.find(x => x.id === t.category_id); if (c) n['group:' + c.grp] = (n['group:' + c.grp] || 0) + 1; }); return n; };
    pilih.attach($('budgetScope'), { title: 'Budget For', search: 'Cari kelompok atau kategori',
      item: (v, text) => { const kind = v.split(':')[0], c = kind === 'category' && db.categories.find(x => x.kind === 'expense' && x.name === text); return { id: v, name: text, group: kind === 'total' ? 'Semua' : kind === 'group' ? 'Per kelompok' : 'Per kategori', icon: () => kind === 'total' ? el('span', 'pickIcon', '💰') : pilih.icon(text, c ? c.grp : text) }; },
      top: list => { const n = spendGroups(); return [...list].sort((a, b) => (b.id === 'total:') - (a.id === 'total:') || (n[b.id] || 0) - (n[a.id] || 0)); } });
    form = Catat({ $, el, rp, split: () => split, pilih, today, db: () => db, type: () => type, editing: () => editing });
    const hint = plan.hint; plan.hint = () => { hint(); form.sync(); };
    ux = UX({ $, el, rp, today, db: () => db, store: () => store, refresh: () => render(), show, fill: t => {
      show('add'); reset(); setType(t.type); $('date').value = t.date; $('account').value = t.account_id; $('vendor').value = t.vendor || '';
      $('amount').value = t.amount.toLocaleString('id-ID'); if (t.category_id) $('category').value = t.category_id; suggest(); plan.hint();
    } });
    extra = Insights({ done: text => { $('ruleSheet').classList.add('hide'); ux.toast(text); }, $, el, rp, today, cut, dmy, db: () => db, store: () => store });
    const logoNames = () => {
      const count = {}; history().forEach(t => { if (t.vendor) count[t.vendor] = (count[t.vendor] || 0) + 1; });
      const keep = $('logoName').value;
      $('logoName').replaceChildren(...[...new Set(db.accounts.map(a => a.name).concat(Object.keys(count).sort((a, b) => count[b] - count[a])))].map(n => new Option(n)));
      if (keep) $('logoName').value = keep;
    };
    $('logoBtn').onclick = () => { logoNames(); $('logoMsg').textContent = ''; $('logoBox').classList.toggle('hide'); };
    $('logoPick').onclick = () => $('logoFile').click();
    $('logoDrop').onclick = () => { Brand.set($('logoName').value, null); $('logoMsg').textContent = 'Kembali ke inisial.'; render(); changed(); };
    $('logoFile').onchange = async () => {
      const file = $('logoFile').files[0]; if (!file) return;
      try { Brand.set($('logoName').value, await Brand.shrink(file)); $('logoMsg').textContent = `Logo ${$('logoName').value} terpasang.`; render(); changed(); }
      catch (e) { $('logoMsg').textContent = 'Gambar tidak bisa dipakai.'; }
      $('logoFile').value = '';
    };
    $('logoMany').onclick = () => $('logoFiles').click();
    $('logoFiles').onchange = async () => {
      const names = [...new Set(db.accounts.map(a => a.name).concat(db.transactions.map(t => t.vendor).filter(Boolean)))], done = [], missed = [];
      for (const file of $('logoFiles').files) {
        const hits = Brand.match(file.name, names);
        if (!hits.length) { missed.push(file.name); continue; }
        try { const url = await Brand.shrink(file); hits.forEach(n => Brand.set(n, url)); done.push(...hits); }
        catch (e) { missed.push(file.name); }
      }
      $('logoFiles').value = '';
      $('logoMsg').textContent = (done.length ? `Terpasang: ${done.join(', ')}.` : 'Belum ada yang terpasang.') + (missed.length ? ` Tidak cocok: ${missed.join(', ')}.` : '');
      render(); changed();
    };
    io = DataIO({ $, el, rp, opt, today, local: true, db: () => db, store: () => store,
      toast: (text, undo) => ux.toast(text, async () => { await undo(); }),
      changed: () => { opt($('account'), db.accounts); opt($('to'), db.accounts); reset(); plan.fillScopes(); plan.renderGoals(); render(); },
      restore: data => { db = data; store.persist(); location.reload(); } });
    // Draf screenshot ditandai di tombol +, dan pemilih ditutup saat lembar draf terbuka
    const watch = () => {
      $('fab').classList.toggle('badge', !$('draftOpen').classList.contains('hide'));
      if (!$('draftSheet').classList.contains('hide')) $('chooser').classList.add('hide');
    };
    [$('draftOpen'), $('draftSheet')].forEach(n => new MutationObserver(watch).observe(n, { attributes: true, attributeFilter: ['class'] }));
    setTimeout(watch);
    // Form yang tertutup sebelum disimpan dilanjutkan, bukan dikosongkan
    Shell({ $, pick: kind => {
      const unsaved = !editing && ['amount', 'vendor', 'note'].some(id => $(id).value.trim()); show('add');
      if (!unsaved) { reset(); setType(kind); return void form.focus(); }
      if ($('date').value === formDay) $('date').value = today();
      formDay = today(); plan.hint(); ux.toast('Isian terakhir dilanjutkan', null, 5000, ['Kosongkan', () => { reset(); setType(kind); form.focus(); }]); form.focus();
    } });
    txPage = TxPage({ pilih, $, el, rp, today, cut, db: () => db, row: txRow, exportCsv: rows => io.exportRows(rows), markPaid: list => claims.markPaid(list), remove: list => ux.remove(list) });
    assets = Assets({ $, el, rp, today, cut, db: () => db, store: () => store, refresh: () => render(), openAccount: id => openHistory({ account: id, range: 'all' }),
      // Harga saham diambil lewat Apps Script (GOOGLEFINANCE), hanya bila sudah tersambung
      stockPrices: async codes => { if (!loadSync()) return null; const r = await call('prices', { codes }); if (!r.ok) throw new Error(r.error); return r.harga; } });
    const report = Report({ rp, today, cut, db: () => db, data: () => lastReport, save: (name, blob) => io.save(name, blob, 'application/pdf') });
    $('pdfBtn').onclick = async () => {
      $('pdfBtn').disabled = true; $('pdfMsg').textContent = 'Menyusun laporan…';
      try { $('pdfMsg').textContent = await report.make() ? 'Laporan PDF disiapkan.' : 'Unduhan dibatalkan atau tidak didukung di sini.'; }
      catch (e) { $('pdfMsg').textContent = 'Gagal membuat PDF: ' + e.message; }
      $('pdfBtn').disabled = false;
    };
    home = Home({ $, el, rp, today, cut, db: () => db, show, openHistory, row: txRow, count: (n, k) => ux.count(n, k) });
    // Tampilan baru (tampilan.js) bekerja lewat pintu ini. Bila gagal dimuat, Arivo kembali ke tampilan lama sendiri.
    if (window.TAMPILAN_BARU) {
      window.ARIVO = { db: () => db, rp, today, cut, show, openHistory, row: txRow, pay: openPay, add: kind => { $('fab').click(); setType(kind); }, fillBill, addBill, edit, report: () => lastReport, tx: () => txPage, plan: () => plan, save: (k, r) => store.saveRow(k, r), toast: (t, u) => ux.toast(t, u) };
      const homeRender = home.render; home.render = () => { homeRender(); if (window.Gaya) try { Gaya.draw(); } catch (e) { window.tampilanGagal(e); } };
      const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error(src + ' tidak termuat')); document.body.append(s); });
      setTimeout(() => load('kartu.js').then(() => load('tampilan.js')).then(() => { if (!window.Gaya || !window.Halaman) throw new Error('tampilan tidak lengkap'); document.documentElement.classList.remove('tunggu'); }).catch(window.tampilanGagal));
    } else if (window.TAMPILAN_GAGAL) setTimeout(() => ux.toast('Tampilan baru gagal dimuat, jadi tampilan lama dipakai.'), 800);
    Manage({ $, pilih, db: () => db, store: () => store, changed: () => {
      opt($('account'), db.accounts); opt($('to'), db.accounts); $('to').selectedIndex = Math.min(1, db.accounts.length - 1);
      reset(); if ($('billSheet').classList.contains('hide')) resetBill(); plan.fillScopes(); plan.renderGoals(); render();
    } });
    // Kartu e-Money sebagai akun sendiri: top up = transfer, pemakaian = pengeluaran
    const card = () => db.accounts.find(a => Livin.isEmoney(a.name));
    const ensureCard = async () => { if (!card()) { await store.addAccount({ name: 'e-Money', opening: 0, sort: Math.max(0, ...db.accounts.map(a => a.sort || 0)) + 1 }); opt($('account'), db.accounts); opt($('to'), db.accounts); render(); } };
    let added = true; try { added = !!localStorage.getItem('bukukas-emoney'); } catch (e) {}
    if (!added) ensureCard().then(() => localStorage.setItem('bukukas-emoney', '1')).catch(e => console.error(e));
    claims = Claims({ $, el, rp, today, dmy, db: () => db, store: () => store, refresh: () => render(), toast: (t, undo) => ux.toast(t, undo) });
    split = Split({ $, pilih, el, rp, today, dmy, db: () => db, store: () => store, drafts: () => importer, leaveForm: () => { reset(); leaveForm(); }, refresh: () => render(), toast: (t, undo) => ux.toast(t, undo) });
    $('friendPay').onclick = () => {
      const t = editing, same = $('date').value === t.date && $('account').value === t.account_id && Ledger.amountOf($('amount').value) === t.amount && $('vendor').value.trim() === (t.vendor || '') && $('category').value === (t.category_id || '') && $('note').value.trim() === (t.note || '');
      if (!same) return void ($('msg').textContent = 'Ada perubahan yang belum disimpan. Ketuk Simpan dulu, lalu catat pembayarannya.');
      split.pay(t.id);
    };
    $('splitOpen').onclick = () => form.splitHere() || split.open({ note: $('note').value.trim(), form: true, amount: Ledger.amountOf($('amount').value) || 0, date: $('date').value, vendor: $('vendor').value.trim(), category_id: $('category').value, account_id: $('account').value });
    const check = Check({ $, el, rp, today, db: () => db, store: () => store, refresh: () => render(), toast: (t, undo) => ux.toast(t, undo) });
    checkDue = () => check.due(); openCheck = () => check.open(true);
    // ---- Sinkron Google Sheets ----
    let busy = false, again = false, timer = null, importer = null;
    const note = text => { $('syncMsg').textContent = text; };
    // DEV hanya boleh bicara dengan Sheet Dev. Repo publik: yang disimpan sidik (SHA-256) alamatnya, bukan alamatnya.
    const SHEET_DEV = 'e9585d30d372c5eff409f15368c078db8de811a8ee1a8cdfbbde9875a17afce0', NOT_DEV = 'DEV hanya boleh tersambung ke Sheet Arivo Dev.';
    const devUrlOk = async url => !window.ARIVO_DEV || /^http:\/\/127\.0\.0\.1[:\/]/.test(url)
      || [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url)))].map(b => b.toString(16).padStart(2, '0')).join('') === SHEET_DEV;
    const call = async (action, body) => {
      const cfg = loadSync();
      if (!await devUrlOk(cfg.url)) throw new Error(NOT_DEV);
      // text/plain supaya Apps Script menerima tanpa preflight
      const res = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ ...body, action, key: cfg.key }) });
      if (!res.ok) throw new Error('server menjawab ' + res.status);
      return res.json();
    };
    const redraw = () => { opt($('account'), db.accounts); opt($('to'), db.accounts); plan.fillScopes(); plan.renderGoals(); render(); if (view === 'bills' && $('billSheet').classList.contains('hide')) renderBills(); if (view === 'budget') plan.renderBudgets(); if (view === 'report') renderReport(); };
    const catchUp = () => { if (importer) importer.reload(); if (fresh()) redraw(); };
    addEventListener('storage', catchUp); addEventListener('pageshow', catchUp);
    // Data dan snapshot harus berpasangan. Snapshot lebih baru dari data akan dibaca sebagai "dihapus di sini".
    const keepBoth = snap => {
      const data = JSON.stringify(db), old = localStorage.getItem('bukukas-snapshot');
      const put = () => { localStorage.setItem('bukukas', data); disk = data; keepJson('bukukas-snapshot', snap); return true; };
      try { return put(); } catch (e) {}
      try { localStorage.removeItem('bukukas-snapshot'); return put(); } catch (e) {}
      try { if (old) localStorage.setItem('bukukas-snapshot', old); } catch (e) {}
      return false;
    };
    const syncNow = async () => {
      if (!loadSync()) return;
      if (!navigator.onLine) return note('Tanpa internet. Catatan tersimpan di perangkat ini dan dikirim saat online.');
      if (busy) return void (again = true);
      busy = true; clearTimeout(timer); note('Menyinkronkan…');
      try {
        if (fresh()) redraw();
        const before = JSON.stringify(db), res = await Sync.run({ ...JSON.parse(before), logos: Brand.all() }, loadJson('bukukas-snapshot'), call);
        if (fresh()) redraw();
        if (JSON.stringify(db) !== before) { // ada perubahan saat menunggu: jangan ditimpa, ulangi
          keepJson('bukukas-snapshot', Sync.snapshotOf(JSON.parse(before), loadJson('bukukas-snapshot'))); changed(); return;
        }
        try { Brand.use(res.db.logos); } catch (e) { note('Penyimpanan penuh, sebagian logo tidak tersimpan.'); }
        delete res.db.logos; // logo disimpan sendiri oleh Brand
        db = res.db;
        const moved = usePayday(), saved = keepBoth(res.snap);
        if (moved) { $('rMonth').value = thisPeriod(); if (view === 'report') renderReport(); if (view === 'bills') renderBills(); if (view === 'settings') $('payday').value = payday; }
        redraw();
        importer.add(res.drafts.map(r => Sync.toDraft(r, db)));
        note((saved ? '' : 'Penyimpanan perangkat penuh, data terbaru hanya ada di Sheets. ') + `Tersinkron ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}. Kirim ${res.sent}, hapus ${res.removed}, ${res.drafts.length} draf menunggu.${res.skipped ? ` ${res.skipped} baris di Sheet dilewati karena tanggal, akun, atau nominalnya belum benar.` : ''}`);
      } catch (e) { note('Gagal sinkron: ' + e.message); }
      finally { busy = false; if (again) { again = false; changed(); } }
    };
    changed = () => { if (!loadSync()) return; clearTimeout(timer); timer = setTimeout(syncNow, 3000); };
    const openSync = on => {
      $('syncSheet').classList.toggle('hide', !on);
      const cfg = loadSync() || {};
      if (on) { $('syncUrl').value = cfg.url || ''; $('syncKey').value = cfg.key || ''; }
    };
    $('syncBtn').onclick = () => openSync(true);
    $('syncClose').onclick = () => openSync(false);
    $('syncSave').onclick = async () => {
      const url = $('syncUrl').value.trim(), key = $('syncKey').value.trim();
      if (!/^https:\/\/script\.google\.com\//.test(url) && !/^http:\/\/127\.0\.0\.1[:\/]/.test(url)) return note('Alamat harus dari script.google.com.');
      if (window.ARIVO_DEV && url === window.prodSyncUrl()) return note('Itu alamat production. Pakai web app Sheet dev.');
      if (!await devUrlOk(url)) return note(NOT_DEV);
      if (!key) return note('Isi kuncinya.');
      const old = loadSync();
      if (!old || old.url !== url) keepJson('bukukas-snapshot', null);
      keepJson('bukukas-sync', { url, key }); await syncNow();
    };
    $('syncScan').onclick = async () => {
      if (!loadSync()) return note('Sambungkan dulu.');
      note('Memeriksa email…');
      try { const r = await call('scanEmail', {}); if (!r.ok) throw new Error(r.error); await syncNow(); } catch (e) { note('Gagal: ' + e.message); }
    };
    $('syncReset').onclick = async () => { // isi perangkat ini diganti isi sheet
      if (!loadSync()) return note('Sambungkan dulu.');
      if ($('syncReset').textContent !== 'Ketuk lagi untuk mengganti data di sini') return void ($('syncReset').textContent = 'Ketuk lagi untuk mengganti data di sini');
      $('syncReset').textContent = 'Ambil ulang dari Sheets';
      db.transactions = db.transactions.filter(t => t.demo); keepJson('bukukas-snapshot', null); await syncNow();
    };
    if (window.ARIVO_DEV) { // buang data uji: DEV disamakan lagi dengan production di perangkat ini
      const btn = $('devMirror'), label = btn.textContent; btn.classList.remove('hide');
      btn.onclick = async () => {
        const cfg = loadSync(), prod = window.prodData();
        if (!prod || !prod.transactions || !prod.transactions.length) return note('Data production tidak ada di perangkat ini. Buka Arivo yang asli dulu, lalu coba lagi.');
        if (cfg && cfg.url === window.prodSyncUrl()) return note('Sambungan DEV mengarah ke production. Dibatalkan.');
        if (btn.textContent === label) return void (btn.textContent = 'Ketuk lagi: data uji di DEV akan dibuang');
        btn.textContent = label;
        if (busy) return note('Sinkron sedang berjalan, coba sebentar lagi.');
        busy = true; clearTimeout(timer); btn.disabled = true; note('Menyamakan dengan production…');
        try {
          const res = cfg ? await Sync.mirror(prod, call) : null;
          db = JSON.parse(JSON.stringify(prod)); delete db.logos;
          keepBoth(cfg ? Sync.snapshotOf(db) : null);
          localStorage.removeItem('bukukas-drafts');
          sessionStorage.setItem('arivo-dev-mirror', res ? `DEV sudah sama dengan production: ${res.changed} dikembalikan, ${res.removed} data uji dihapus.` : 'DEV di perangkat ini sudah sama dengan production.');
          location.reload();
        } catch (e) { busy = false; btn.disabled = false; note('Gagal menyamakan: ' + e.message); }
      };
      const done = sessionStorage.getItem('arivo-dev-mirror');
      if (done) { sessionStorage.removeItem('arivo-dev-mirror'); setTimeout(() => ux.toast(done), 600); }
    }
    $('syncOff').onclick = () => { keepJson('bukukas-sync', null); keepJson('bukukas-snapshot', null); $('syncUrl').value = $('syncKey').value = ''; note('Sambungan diputus. Data di perangkat ini tetap ada.'); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { catchUp(); syncNow(); } });
    const wrong = loadSync();
    if (wrong) devUrlOk(wrong.url).then(ok => { if (ok) return; keepJson('bukukas-sync', null); keepJson('bukukas-snapshot', null); note(NOT_DEV); ux.toast('Sambungan DEV diputus karena bukan ke Sheet Arivo Dev. Data asli aman.', null, 15000); });
    setTimeout(syncNow, 300);
    Phone({ $, el, config: loadSync, online: () => syncNow() });
    const discard = sources => { if (sources.length && loadSync()) call('rejectDrafts', { sumber: sources }).catch(e => note('Gagal membuang draf di server: ' + e.message)); };
    importer = Importer({ $, pilih, el, ensureCard, discard, split: seed => split.open(seed), settle: (id, x) => split.settle(id, x), dmy, db: () => db, store: () => store, history, refresh: () => render(), saved: (n, left) => { if (view === 'add') leaveForm(); ux.toast(`${n} draf disimpan${left ? ` · ${left} belum dipilih` : ''}`); } });
    $('login').classList.add('hide'); $('rMonth').value = thisPeriod(); show('home');
    if (damaged) ux.toast(loadSync() ? 'Data di perangkat ini rusak. Mengambil ulang dari Google Sheets.' : 'Data di perangkat ini rusak dan tidak terbaca. Pulihkan dari cadangan di Settings > Impor & ekspor data.', null, 15000);
    $('types').replaceChildren(...Object.entries(TYPES).filter(([t]) => t !== 'save').map(([t, label]) => {
      const b = el('button', '', label); b.type = 'button'; b.dataset.t = t; b.onclick = () => setType(t); return b;
    }));
    opt($('account'), db.accounts); opt($('to'), db.accounts); $('to').selectedIndex = 1; plan.renderGoals();
    form.mode(); reset(); if ($('billSheet').classList.contains('hide')) resetBill(); render();
  }

  // Vendor yang pernah dipakai mengisi kategori otomatis
  $('vendor').oninput = () => {
    const v = $('vendor').value.trim().toLowerCase();
    suggest();
    const last = history().filter(t => t.type === type && (t.vendor || '').toLowerCase() === v).sort((a, b) => a.date.localeCompare(b.date)).pop();
    if (last) { $('category').value = last.category_id; plan.hint(); }
  };
  $('amount').oninput = () => { suggest(); plan.hint(); };
  $('claim').onchange = () => { claimFields(); plan.hint(); };
  $('cancel').onclick = () => { reset(); $('msg').textContent = ''; leaveForm(); };
  $('del').onclick = async () => { // konfirmasinya di ux.remove
    try { if (await ux.remove([editing])) { reset(); leaveForm(); } } catch (e) { $('msg').textContent = 'Gagal menghapus: ' + e.message; }
  };
  let sureDate = '';
  $('form').onsubmit = async ev => {
    ev.preventDefault(); $('msg').textContent = '';
    let amount = Ledger.amountOf($('amount').value);
    if (editing && type === 'adjust' && amount === 0) return void ($('msg').textContent = 'Selisih tidak boleh 0. Ketuk Hapus kalau penyesuaian ini tidak diperlukan.');
    if (amount === null || (type !== 'adjust' && amount <= 0)) return void ($('msg').textContent = 'Nominal tidak valid. Contoh: 25000 atau 25.000');
    const account_id = $('account').value, to = type === 'transfer' ? $('to').value : null;
    if (to === account_id) return void ($('msg').textContent = 'Akun asal dan tujuan harus berbeda.');
    if (type === 'adjust' && !editing) {
      amount -= Ledger.balances(db.accounts, db.transactions)[account_id];
      if (!amount) return void ($('msg').textContent = 'Saldo sudah sesuai.');
    }
    if (type === 'save') {
      if (!$('goal').value) return void ($('msg').textContent = 'Buat target tabungan dulu di menu Budget.');
      if ($('saveDir').value === 'out') amount = -amount;
    }
    const when = $('date').value, ahead = Ledger.daysBetween(today(), when);
    if (when < '2000-01-01') return void ($('msg').textContent = 'Tahunnya tidak valid. Periksa tanggalnya.');
    if (ahead > 31 && sureDate !== when && !(editing && editing.date === when)) { // biasanya salah ketik tahun
      sureDate = when;
      return void ($('msg').textContent = `Tanggalnya ${new Date(when + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}, masih ${ahead} hari lagi. Kalau benar, ketuk Simpan sekali lagi.`);
    }
    const fee = type === 'transfer' && !editing && $('fee').value.trim() ? Ledger.parseAmount($('fee').value.trim()) : 0;
    if (fee === null) return void ($('msg').textContent = 'Biaya admin tidak valid.');
    const cat = type === 'expense' || type === 'income';
    if (cat && !$('category').value && !(editing && !editing.category_id)) return void ($('msg').textContent = 'Pilih kategori dulu.');
    const t = { date: $('date').value, type, account_id, to_account_id: to, amount,
      category_id: cat ? $('category').value || null : null, vendor: cat ? $('vendor').value.trim() : '', note: $('note').value.trim(), tags: claimTags() };
    if (type === 'save') Object.assign(t, { goal_id: $('goal').value });
    if (editing) Object.assign(t, { id: editing.id, bill_id: editing.bill_id || null, bill_month: editing.bill_month || null, ...Object.fromEntries(['source', 'merchant', 'demo'].filter(k => editing[k]).map(k => [k, editing[k]])) });
    const newName = $('newCat').value.trim(), isNew = cat && $('category').value === 'new';
    if (isNew && !newName) return void ($('msg').textContent = 'Isi nama kategori baru.');
    const btn = ev.submitter; btn.disabled = true;
    try {
      if (isNew) {
        const found = db.categories.find(c => c.kind === type && c.name.toLowerCase() === newName.toLowerCase());
        t.category_id = found ? found.id : await store.addCategory({ name: newName, kind: type, grp: type === 'income' ? newName : 'Others', sort: 999 });
        $('newCat').value = '';
      }
      const shared = !editing && type === 'expense' && form.share();
      if (shared) { sureDate = ''; return await split.quick({ ...shared, amount: t.amount, category_id: t.category_id }); }
      const before = editing ? { ...editing } : null, had = new Set(db.transactions.map(x => x.id));
      await store.save(t);
      if (fee) {
        const feeCat = db.categories.find(c => c.kind === 'expense' && c.name === 'Admin Fees');
        await store.save({ date: t.date, type: 'expense', account_id: t.account_id, to_account_id: null, amount: fee, category_id: feeCat.id, vendor: 'Biaya transfer', note: '' });
      }
      const added = db.transactions.filter(x => !had.has(x.id)).map(x => x.id), kind = type;
      sureDate = ''; reset(); render(); leaveForm();
      ux.toast(`${before ? 'Perubahan disimpan' : 'Tersimpan'} · ${!before && kind === 'expense' && t.tags.includes('talangan') ? 'talangan ' : ''}${rp(Math.abs(t.amount))}`,
        before ? () => store.save(before) : async () => { for (const id of added) await store.remove(id); }, 0,
        before || kind === 'adjust' ? null : ['Catat lagi', () => { show('add'); reset(); setType(kind); $('date').value = t.date; $('account').value = t.account_id; form.keepAccount(); plan.hint(); form.focus(); }]); }
    catch (e) { $('msg').textContent = 'Gagal menyimpan: ' + e.message; }
    finally { btn.disabled = false; }
  };

  const root = document.documentElement;
  const isDark = () => root.dataset.theme === 'dark';
  const themeLabel = () => { Icons.label($('theme'), isDark() ? 'sun' : 'moon', isDark() ? 'Pakai tema terang' : 'Pakai tema gelap'); $('theme').setAttribute('aria-label', isDark() ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'); };
  $('theme').onclick = () => {
    root.dataset.theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('bukukas-theme', root.dataset.theme); } catch (e) {}
    themeLabel();
  };
  themeLabel();
  const privacyLabel = () => { Icons.label($('privacy'), window.PRIVATE ? 'eyeOff' : 'eye'); $('privacy').setAttribute('aria-label', window.PRIVATE ? 'Tampilkan nominal' : 'Sembunyikan nominal'); $('privacy').setAttribute('aria-pressed', !!window.PRIVATE); };
  $('privacy').onclick = () => {
    window.PRIVATE = !window.PRIVATE;
    try { localStorage.setItem('bukukas-privacy', window.PRIVATE ? '1' : '0'); } catch (e) {}
    privacyLabel();
    if (home) { render(); suggest(); plan.hint(); if (view !== 'add') show(view); }
  };
  privacyLabel();

  store = localStore;
  $('mode').textContent = loadSync() ? 'Tersambung ke Google Sheets.' : 'Data tersimpan di browser ini.';
  start().catch(e => { $('mode').textContent = 'Gagal memuat: ' + e.message; });
})();
