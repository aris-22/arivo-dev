// Grafik SVG untuk laporan, tanpa pustaka luar.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.append(e);
    return e;
  };
  const short = n => window.PRIVATE ? '•••' : (n < 0 ? '-' : '') + (Math.abs(n) >= 1e6 ? (Math.abs(n) / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt' : Math.abs(n) >= 1e3 ? Math.round(Math.abs(n) / 1e3) + ' rb' : String(Math.abs(n)));
  const niceMax = v => { const p = 10 ** Math.floor(Math.log10(v || 1)); return [1, 2, 4, 6, 8, 10].map(k => k * p).find(x => x >= v) || 10 * p; };
  const frame = (box, h, label) => { box.replaceChildren(); return svg('svg', { viewBox: `0 0 320 ${h}`, role: 'img', 'aria-label': label, width: '100%' }, box); };
  const grid = (s, max, y, x0) => [0, .5, 1].forEach(f => {
    svg('line', { x1: x0, x2: 320, y1: y(max * f), y2: y(max * f), class: 'gl' }, s);
    svg('text', { x: 0, y: y(max * f) + 3, class: 'ax' }, s).textContent = short(max * f);
  });

  function donut(box, slices, total, pick) { // slices: [{share, color, label}]; pick(i | null) saat irisan diketuk
    box.replaceChildren();
    const s = svg('svg', { viewBox: '0 0 200 200', width: 200, height: 200, role: 'img', 'aria-label': 'Porsi per kelompok' }, box);
    const r = 80; let at = 0, head, mid;
    if (!slices.length) svg('circle', { cx: 100, cy: 100, r, fill: 'none', stroke: 'var(--line)', 'stroke-width': 26 }, s);
    // Tiap irisan adalah busur sendiri, supaya area ketuknya pas
    const xy = f => `${(100 + r * Math.sin(f * 2 * Math.PI)).toFixed(3)} ${(100 - r * Math.cos(f * 2 * Math.PI)).toFixed(3)}`;
    slices.forEach((x, i) => {
      const end = at + x.share, gap = slices.length > 1 ? Math.min(.002, x.share / 4) : 0;
      const from = at + gap, to = Math.min(end - gap, at + .9999), half = (from + to) / 2;
      const d = `M${xy(from)}A${r} ${r} 0 0 1 ${xy(half)}A${r} ${r} 0 0 1 ${xy(to)}`;
      const arc = svg('path', { d, fill: 'none', stroke: x.color, 'stroke-width': 26, class: 'arc' }, s);
      svg('title', {}, arc).textContent = x.label; at = end;
      arc.onclick = () => {
        const on = arc.classList.contains('on');
        s.querySelectorAll('.arc').forEach(a => { a.classList.remove('on'); a.style.opacity = on ? 1 : .35; });
        if (!on) { arc.classList.add('on'); arc.style.opacity = 1; }
        head.textContent = on ? 'Total' : x.name; mid.textContent = on ? total : x.value;
        if (pick) pick(on ? null : i);
      };
    });
    head = svg('text', { x: 100, y: 92, class: 'ax', 'text-anchor': 'middle' }, s); head.textContent = 'Total';
    mid = svg('text', { x: 100, y: 114, class: 'mid', 'text-anchor': 'middle' }, s); mid.textContent = total;
  }

  // Akumulasi pengeluaran harian: bulan ini vs bulan lalu. Ketuk/geser untuk membaca angka.
  function cumulative(box, out, cur, prev, days, names, rp, dayLabel) {
    const s = frame(box, 170, 'Akumulasi pengeluaran harian dibanding bulan lalu');
    const max = niceMax(Math.max(1, ...cur, ...prev));
    const n = Math.max(days, prev.length), x = i => 40 + i / Math.max(n - 1, 1) * 272, y = v => 146 - v / max * 132;
    grid(s, max, y, 40);
    [1, 10, 20, n].forEach(d => svg('text', { x: x(d - 1), y: 164, class: 'ax', 'text-anchor': d === n ? 'end' : 'middle' }, s).textContent = dayLabel(d - 1));
    const path = a => a.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join('');
    if (prev.length) svg('path', { d: path(prev), class: 'ln prev' }, s);
    if (cur.length) {
      svg('path', { d: `${path(cur)}L${x(cur.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`, class: 'area' }, s);
      svg('path', { d: path(cur), class: 'ln cur' }, s);
      svg('circle', { cx: x(cur.length - 1), cy: y(cur.at(-1)), r: 4, class: 'pt' }, s);
    }
    const cross = svg('line', { y1: 14, y2: 146, class: 'cross', visibility: 'hidden' }, s);
    const read = i => {
      out.textContent = `${dayLabel(i)}: ${names[0]} ${i < cur.length ? rp(cur[i]) : '-'} · ${names[1]} ${i < prev.length ? rp(prev[i]) : '-'}`;
    };
    const move = ev => {
      const r = s.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round(((ev.clientX - r.left) / r.width * 320 - 40) / 272 * (n - 1))));
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible'); read(i);
    };
    s.style.touchAction = 'pan-y'; s.onpointermove = move; s.onpointerdown = move;
    out.textContent = cur.length ? `Sampai ${dayLabel(cur.length - 1)}: ${rp(cur.at(-1))}` + (prev.length ? ` · ${names[1]} di hari ke-${Math.min(cur.length, prev.length)} ${rp(prev[Math.min(cur.length, prev.length) - 1])}` : '') : 'Belum ada pengeluaran.';
  }

  function trend(box, data, selected, label, pick, rp) { // data: [{m, income, expense}]
    const s = frame(box, 170, 'Pemasukan dan pengeluaran 6 bulan');
    const max = niceMax(Math.max(1, ...data.flatMap(d => [d.income, d.expense]))), y = v => 146 - v / max * 132;
    grid(s, max, y, 40);
    data.forEach((d, i) => {
      const x = 40 + i * 46.6, g = svg('g', { class: 'mon' + (d.m === selected ? ' sel' : '') }, s);
      svg('rect', { x, y: 8, width: 46.6, height: 160, class: 'hit' }, g);
      [['income', 'var(--c1)', 11], ['expense', 'var(--c2)', 25]].forEach(([k, color, dx]) => {
        const h = d[k] / max * 132; if (!h) return;
        const r = Math.min(4, h);
        svg('path', { d: `M${x + dx} 146v${-(h - r)}q0 ${-r} ${r} ${-r}h${12 - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`, fill: color }, g);
      });
      svg('text', { x: x + 23, y: 164, class: 'ax', 'text-anchor': 'middle' }, g).textContent = label(d.m);
      svg('title', {}, g).textContent = `${label(d.m)}: masuk ${rp(d.income)}, keluar ${rp(d.expense)}`;
      g.onclick = () => pick(d.m);
    });
  }

  // Data contoh (acak tapi tetap) hanya untuk pratinjau, tidak pernah disimpan.
  function sample(db, month) {
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const cat = (n, k) => db.categories.find(c => c.name === n && c.kind === k).id, acc = db.accounts.map(a => a.id), txs = [];
    const spend = [['Food & Beverage', 'Makan siang', 25000, .9], ['Jajan', 'Jajanan', 12000, .5], ['Online Ride', 'Ojek', 15000, .4], ['Parents', 'Warung', 80000, .2], ['Monthly Groceries', 'Minimarket', 90000, .12], ['Coffee Shop', 'Kedai kopi', 22000, .15], ['Subscription (Netflix, Disney, Vidio)', 'Langganan', 150000, .03], ['Skincare', 'Toko', 75000, .05]];
    const add = (date, type, name, vendor, amount) => txs.push({ id: 's' + txs.length, date, type, account_id: acc[Math.floor(rnd() * Math.min(3, acc.length))], category_id: cat(name, type), vendor, amount, note: '' });
    for (let back = 5; back >= 0; back--) {
      const m = Ledger.shiftMonth(month, -back), last = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate();
      add(m + '-01', 'income', 'Salary', 'Kantor', 6000000);
      if (rnd() > .4) add(m + '-15', 'income', 'Incoming Transfer', 'Reimburse', 300000 + Math.round(rnd() * 8) * 50000);
      add(m + '-02', 'expense', 'Rent', 'Kost', 1200000);
      for (let d = 1; d <= (back ? last : 26); d++) spend.forEach(([n, v, base, chance]) => {
        if (rnd() < chance) add(`${m}-${String(d).padStart(2, '0')}`, 'expense', n, v, Math.round(base * (.6 + rnd()) / 500) * 500);
      });
    }
    return { ...db, transactions: txs };
  }
  // Salinan Finku (data-finku.js) untuk pembanding; hanya dibaca, tidak disimpan.
  function finku(db) {
    const accounts = db.accounts.slice(), categories = db.categories.slice(), txs = [];
    const accName = { B: 'BTN', G: 'GoPay', S: 'Sea Bank', C: 'Cash' };
    const find = (list, test, make) => list.find(test) || (list.push(make), make);
    for (const line of window.FINKU.trim().split('\n')) {
      const date = `2026-${line.slice(0, 2)}-${line.slice(2, 4)}`;
      for (const row of line.slice(5).split(';')) {
        const p = row.split(' '), type = p[0][0] === '+' ? 'income' : 'expense', name = window.FINKU_CODES[p[0].replace('+', '')];
        const amount = +p.pop(), a = accName[p[1]], vendor = p.slice(2).join(' ');
        const acc = find(accounts, x => x.name === a, { id: 'fa' + a, name: a });
        const cat = find(categories, x => x.name === name && x.kind === type, { id: 'fc' + name, name, kind: type, grp: 'Others' });
        const put = name === 'Emergency Fund', take = type === 'income' && vendor === 'Dana Darurat';
        txs.push(put || take
          ? { id: 'f' + txs.length, date, type: 'save', goal_id: 'dana-darurat', account_id: acc.id, category_id: null, vendor: 'Dana Darurat', amount: put ? amount : -amount, note: '' }
          : { id: 'f' + txs.length, date, type, account_id: acc.id, category_id: cat.id, vendor: vendor === '-' ? '' : vendor, amount, note: '' });
      }
    }
    return { accounts, categories, transactions: txs };
  }
  // Ikon per kategori; yang tidak terdaftar memakai ikon kelompoknya
  const ICONS = {
    'Food & Beverage': '🍚', 'Restaurant': '🍽️', 'Food delivery': '🛵', 'Coffee Shop': '☕', 'Fast Food': '🍔', 'Bakery & Cake Shop': '🥐', 'Jajan': '🍡', 'Alcoholic Beverages': '🍷',
    'Transportation': '🚗', 'Online Ride': '🛵', 'Public Transportation': '🚌', 'Parking Fee': '🅿️', 'Fuel': '⛽', 'Vehicle Maintenance': '🔧', 'Toll Fee': '🛣️',
    'Household Needs': '🏠', 'Monthly Groceries': '🛒', 'Home Furnishings': '🛋️', 'Kitchen Supplies': '🍳', 'Bathroom Supplies': '🧴',
    'Bills & Utilities': '🧾', 'Phone, Mobile & Internet': '📱', 'Electricity': '⚡', 'Water': '💧', 'Rent': '🏘️',
    'Pets': '🐾', 'Family': '👨‍👩‍👧', 'Parents': '👫', 'Siblings & Friends': '🤝',
    'Shopping': '🛍️', 'Clothing': '👕', 'Electronics': '🔌', 'Accessories': '⌚', 'Skincare': '🧴', 'E-Cigarettes & Vape': '💨',
    'Health & Sports': '💪', 'Pharmacy': '💊', 'Doctor': '🩺', 'Sports': '🏋️', 'Salon': '💇',
    'Donations & Gifts': '🎁', 'Gift': '🎁', 'Travel': '✈️', 'Tickets': '🎫', 'Entertainment': '🎬', 'Subscription (Netflix, Disney, Vidio)': '📺', 'Game Vouchers': '🎮',
    'Education': '📚', 'Loans': '💳', 'Investment': '📈', 'Business': '💼', 'Other Financial Expenses': '💸', 'Admin Fees': '🏦', 'E-Wallet Top Up': '👛', 'Emergency Fund': '🛟', 'Tax Payment': '🏛️',
    'Other Services': '🧰', 'Logistics': '📦', 'Salary': '💰', 'Bonus': '🎉', 'Incoming Transfer': '📥'
  };
  const icon = (name, grp) => ICONS[name] || ICONS[grp] || '🔹';

  // Kalender pengeluaran harian: satu warna, makin pekat makin besar (dibagi per peringkat agar sewa tidak menenggelamkan yang lain)
  function calendar(box, out, days, rp) { // days: [{date, total, count, future, label}]
    box.replaceChildren();
    const add = (cls, text) => { const e = document.createElement(cls.startsWith('day') ? 'button' : 'div'); e.className = cls; e.textContent = text; box.append(e); return e; };
    ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].forEach(d => add('dow', d));
    const lead = (new Date(days[0].date + 'T00:00').getDay() + 6) % 7;
    for (let i = 0; i < lead; i++) add('', '');
    const sorted = days.map(d => d.total).filter(Boolean).sort((a, b) => a - b);
    const level = v => !v ? 0 : 1 + Math.min(3, Math.floor(sorted.indexOf(v) / sorted.length * 4));
    const read = d => d.future ? `${d.label}: belum terjadi` : `${d.label}: ${rp(d.total)}${d.count ? ` · ${d.count} transaksi` : ''}`;
    days.forEach(d => {
      const c = add(`day l${level(d.total)}${d.future ? ' future' : ''}`, String(+d.date.slice(8)));
      c.type = 'button'; c.setAttribute('aria-label', read(d));
      c.onclick = () => { [...box.children].forEach(x => x.classList.remove('pick')); c.classList.add('pick'); out.textContent = read(d); };
    });
    const top = days.reduce((a, b) => b.total > a.total ? b : a);
    const free = days.filter(d => !d.future && !d.total).length;
    out.textContent = top.total ? `Paling boros ${top.label} (${rp(top.total)}) · ${free} hari tanpa pengeluaran` : 'Belum ada pengeluaran.';
  }

  const div = (parent, cls, text) => { const e = document.createElement('div'); e.className = cls; e.textContent = text || ''; parent.append(e); return e; };

  // Naik/turun dibanding periode lalu: kanan = naik, kiri = turun
  function movers(box, rows, rp) { // rows: [{name, icon, delta}]
    box.replaceChildren();
    const max = Math.max(1, ...rows.map(r => Math.abs(r.delta)));
    rows.forEach(r => {
      const line = div(box, 'mover'), head = div(line, 'line');
      div(head, '', `${r.icon} ${r.name}`); div(head, 'num', (r.delta > 0 ? '▲ +' : '▼ −') + rp(Math.abs(r.delta)));
      const axis = div(line, 'axis'), bar = div(axis, r.delta > 0 ? 'upbar' : 'downbar');
      bar.style.width = Math.abs(r.delta) / max * 50 + '%';
    });
  }

  // Rata-rata belanja rutin per hari dalam seminggu
  function weekdays(box, out, avg, rp) { // avg: 7 angka mulai Senin
    box.replaceChildren();
    const names = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'], max = Math.max(1, ...avg), top = avg.indexOf(Math.max(...avg));
    avg.forEach((v, i) => {
      const col = document.createElement('button'); col.type = 'button'; col.className = 'wd' + (i === top && v ? ' top' : ''); box.append(col);
      div(col, 'val', v ? short(Math.round(v)) : '-'); const area = div(col, 'col'); div(area, '').style.height = v / max * 100 + '%'; div(col, 'name', names[i].slice(0, 3));
      col.setAttribute('aria-label', `${names[i]}: ${rp(Math.round(v))}`);
      col.onclick = () => { out.textContent = `${names[i]}: rata-rata ${rp(Math.round(v))}`; };
    });
    out.textContent = avg[top] ? `${names[top]} paling boros, rata-rata ${rp(Math.round(avg[top]))}` : 'Belum ada belanja rutin.';
  }

  window.Charts = { movers, weekdays, icon, calendar, donut, cumulative, trend, sample, finku, short };
})();
