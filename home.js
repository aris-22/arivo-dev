// Beranda: total saldo, ringkasan per hari/minggu/bulan, tagihan, dan insight.
window.Home = function (ctx) {
  const { $, el, rp } = ctx;
  const fmt = (d, o) => new Date(d + 'T00:00').toLocaleDateString('id-ID', o);
  const dm = d => fmt(d, { day: 'numeric', month: 'short' });
  const head = (title, label, view) => {
    const row = el('div', 'headRow'), b = el('button', 'mini', label); b.type = 'button'; b.onclick = () => ctx.show(view);
    row.append(el('h2', '', title), b); return row;
  };
  const bar = (ratio, color) => { const t = el('div', 'track'), i = el('i'); i.style.width = Math.min(Math.max(ratio, 0), 1) * 100 + '%'; i.style.background = color; t.append(i); return t; };
  let span = 'month', shift = 0; // rentang ringkasan dan berapa langkah ke belakang

  function rangeOf(now) {
    if (span === 'day') { const d = Ledger.addDays(now, shift); return { start: d, end: d, title: shift === 0 ? 'Hari ini' : shift === -1 ? 'Kemarin' : fmt(d, { weekday: 'long', day: 'numeric', month: 'short' }) }; }
    if (span === 'week') {
      const monday = Ledger.addDays(now, -((new Date(now + 'T00:00').getDay() + 6) % 7) + shift * 7), end = Ledger.addDays(monday, 6);
      return { start: monday, end, title: shift === 0 ? 'Minggu ini' : `${dm(monday)} – ${dm(end)}` };
    }
    const m = Ledger.shiftMonth(Ledger.periodOf(now, ctx.cut()), shift), r = Ledger.periodRange(m, ctx.cut());
    return { ...r, title: `${dm(r.start)} – ${dm(r.end)}` };
  }

  let pane = 'chart';
  // Sembunyikan baris yang tidak muat, supaya beranda tidak perlu digulir
  function fit() {
    const box = $('homePanel'), open = box.querySelector(`[data-pane=${pane}]`);
    const rows = [...(pane === 'recent' ? $('recent').children : pane === 'bills' ? $('homeBills').querySelectorAll('.card') : pane === 'top' ? $('homeTop').querySelectorAll('.card') : pane === 'tips' ? $('homeTips').querySelectorAll('.tip') : [])];
    rows.forEach(r => r.classList.remove('hide'));
    if (!open.offsetParent) return;
    const bottom = box.getBoundingClientRect().bottom - 4;
    rows.forEach((r, i) => { if (i && r.getBoundingClientRect().bottom > bottom) r.classList.add('hide'); });
  }
  function tab(name) {
    pane = name;
    document.querySelectorAll('#homePanel [data-pane]').forEach(p => p.classList.toggle('hide', p.dataset.pane !== name));
    [...$('homeTabs').children].forEach(b => { b.classList.toggle('on', b.dataset.p === name); b.setAttribute('aria-selected', b.dataset.p === name); });
    fit();
  }

  // Saat landscape lebar, grafik pindah ke kolom kiri supaya tidak ada ruang kosong
  const wide = matchMedia('(orientation:landscape) and (min-width:900px)');
  let moved = false;
  function arrange() {
    const chart = document.querySelector('[data-pane=chart]'), side = $('homeSide');
    (wide.matches ? side : $('homePanel')).prepend(chart);
    side.classList.toggle('hide', !wide.matches);
    $('homeTabs').firstElementChild.classList.toggle('hide', wide.matches);
    if (wide.matches) { chart.classList.remove('hide'); if (pane === 'chart') { pane = 'recent'; moved = true; } }
    else if (moved) { pane = 'chart'; moved = false; }
    tab(pane);
  }

  function render() {
    const db = ctx.db(), now = ctx.today(), m = Ledger.periodOf(now, ctx.cut()), { start, end } = Ledger.periodRange(m, ctx.cut());
    const cat = id => db.categories.find(c => c.id === id) || {};
    const txs = Ledger.summaryTxs(db).map(t => ({ ...t, period: Ledger.periodOf(t.date, ctx.cut()) }));
    const mine = txs.filter(t => t.period === m && t.type === 'expense');
    const sum = Ledger.monthSummary(txs, m), left = Ledger.daysBetween(now, end) + 1, elapsed = Ledger.daysBetween(start, now) + 1;
    const prevM = Ledger.shiftMonth(m, -1), before = Ledger.monthSummary(txs, prevM);
    const saved = txs.filter(t => t.period === m && t.type === 'save').reduce((a, t) => a + t.amount, 0);

    // Kartu utama: total saldo lalu tiga angka periode ini
    const total = Object.values(Ledger.balances(db.accounts, db.transactions)).reduce((a, b) => a + b, 0);
    // Dana Darurat (saldo target yang diikuti) masuk Tabungan; talangan kantor yang belum diganti tidak ikut dibelanjakan
    const fund = (db.goals || []).find(g => /dana darurat/i.test(String(g.name)));
    const reserved = fund ? Ledger.goalSaved(fund, db.accounts, db.transactions) : 0;
    const waiting = Ledger.pendingClaims(db.transactions).reduce((a, t) => a + t.amount, 0);
    const tile = (cls, name, value, note, go) => {
      const b = el('button', 'stat ' + cls); b.type = 'button'; b.onclick = go;
      b.append(el('span', 'mute', name), el('span', 'num', rp(value)), el('span', 'mute', note)); return b;
    };
    const vs = (a, b) => { const c = Ledger.change(a, b); return c === null || c === undefined || !b ? 'periode ini' : `${a >= b ? '+' : '−'}${Math.round(Math.abs(a - b) / b * 100)}% dari lalu`; };
    const list = type => () => ctx.openHistory({ type });
    const stats = el('div', 'stats');
    stats.append(tile('inc', 'Pemasukan', sum.income, vs(sum.income, before.income), list('income')),
      tile('exp', 'Pengeluaran', sum.expense, vs(sum.expense, before.expense), list('expense')),
      fund ? tile('sav', 'Tabungan', reserved, fund.account_id ? `saldo ${(db.accounts.find(a => a.id === fund.account_id) || {}).name || 'akun Dana Darurat'}` : 'saldo Dana Darurat', () => ctx.show('budget'))
        : tile('sav', 'Tabungan', saved, saved < 0 ? 'diambil dari tabungan' : sum.income ? `${Math.round(saved / sum.income * 100)}% pemasukan` : 'periode ini', () => ctx.show('budget')));
    const amount = el('div', 'hero', rp(total));
    $('homeAssets').replaceChildren(el('div', 'mute', 'Total saldo'), amount, stats, $('accStrip'));
    ctx.count(amount, 'assets');

    // Aman dibelanjakan: saldo di luar Dana Darurat, dikurangi talangan kantor yang belum diganti.
    // Kalau anggaran total sudah diisi, dibatasi juga oleh sisa anggaran.
    const budget = db.budgets.find(b => b.scope === 'total'), cash = Math.max(0, total - reserved);
    const hero = $('homeHero');
    const note = [];
    if (reserved) note.push(`Dana Darurat ${rp(reserved)} tidak dihitung`);
    if (!budget) {
      const perDay = Math.floor(cash / left / 1000) * 1000;
      hero.replaceChildren(el('div', 'mute', 'Aman dibelanjakan per hari'),
        el('div', 'big', rp(perDay)),
        el('div', 'mute', `Saldo di luar Dana Darurat ${rp(cash)} untuk ${left} hari, sampai ${dm(end)}`),
        ...(note.length ? [el('div', 'mute', note.join(' · '))] : []));
    } else {
      const rest = budget.amount - sum.expense, free = Math.min(rest, cash), perDay = Math.max(0, Math.floor(free / left / 1000) * 1000);
      const meter = el('div', 'meter'), fill = el('i', rest < 0 ? 'over' : '');
      fill.style.width = Math.min(sum.expense / budget.amount, 1) * 100 + '%'; meter.append(fill);
      hero.replaceChildren(el('div', 'mute', rest < 0 ? '⚠️ Lewat anggaran' : 'Aman dibelanjakan per hari'),
        el('div', 'big', rp(rest < 0 ? -rest : perDay)),
        el('div', 'mute', rest < 0 ? `${left} hari lagi sampai periode berakhir` : `Sisa anggaran ${rp(rest)}, saldo bebas ${rp(cash)}, untuk ${left} hari`),
        ...(note.length ? [el('div', 'mute', note.join(' · '))] : []),
        meter, el('div', 'mute', `Terpakai ${rp(sum.expense)} dari anggaran ${rp(budget.amount)} (${Math.round(sum.expense / budget.amount * 100)}%)`));
    }

    renderRange(db, now, cat);

    // Tagihan yang belum dibayar sampai akhir periode
    const due = [];
    db.bills.forEach(b => Ledger.billDues(b, end).forEach(d => {
      if (!db.transactions.some(t => t.bill_id === b.id && t.bill_month === d.month)) due.push({ b, d });
    }));
    due.sort((a, b) => a.d.date.localeCompare(b.d.date));
    $('homeBills').replaceChildren(head('Upcoming Bills', 'Manage', 'bills'), ...(due.length ? due.slice(0, 3).map(({ b, d }) => {
      const row = el('div', 'line card'), n = Ledger.daysBetween(now, d.date);
      const name = el('div'); name.append(el('div', '', b.name), el('div', n < 0 ? 'out' : 'mute', n < 0 ? `terlambat ${-n} hari` : n ? `${dm(d.date)} · ${n} hari lagi` : 'hari ini'));
      row.append(name, el('div', 'num', rp(b.amount))); return row;
    }) : [el('p', 'mute', db.bills.length ? 'Semua tagihan periode ini sudah dibayar.' : 'Belum ada tagihan yang dicatat.')]));

    // Insight singkat, dibandingkan dengan jumlah hari yang sama di periode lalu
    const tips = [], prevStart = Ledger.periodRange(prevM, ctx.cut()).start, until = Ledger.addDays(prevStart, elapsed - 1);
    const prev = txs.filter(t => t.period === prevM && t.type === 'expense' && t.date <= until).reduce((a, t) => a + t.amount, 0);
    const upTo = mine.filter(t => t.date <= now).reduce((a, t) => a + t.amount, 0);
    if (prev && upTo) {
      const diff = upTo - prev;
      tips.push([diff > 0 ? '📈' : '📉', `Pengeluaran ${rp(Math.abs(diff))} ${diff > 0 ? 'lebih tinggi' : 'lebih rendah'} dibanding ${elapsed} hari pertama periode lalu.`]);
    }
    const routine = {};
    mine.forEach(t => { const n = cat(t.category_id).name; if (n && !['Rent', 'Emergency Fund'].includes(n)) routine[n] = (routine[n] || 0) + t.amount; });
    const [most] = Object.entries(routine).sort((a, b) => b[1] - a[1]);
    if (most) tips.push(['✂️', `${most[0]} belanja rutin terbesar (${rp(most[1])}). Kurangi 20% bisa hemat ${rp(Math.round(most[1] * .2 / 1000) * 1000)}.`]);
    $('homeTips').replaceChildren(...(tips.length ? [el('h2', '', 'Insights'), (() => {
      const card = el('div', 'card'); card.append(...tips.map(([icon, text]) => { const row = el('div', 'tip'); row.append(el('span', 'tile', icon), el('div', '', text)); return row; })); return card;
    })()] : [el('p', 'mute', 'Insight muncul setelah ada pengeluaran di periode ini.')]));

    const recent = db.transactions.filter(t => t.type !== 'adjust').reverse().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
    $('recent').replaceChildren(...(recent.length ? recent.map(ctx.row) : [el('p', 'mute', 'Belum ada transaksi.')]));
    arrange();
  }

  function renderRange(db, now, cat) {
    const r = rangeOf(now), inside = Ledger.summaryTxs(db).filter(t => t.date >= r.start && t.date <= r.end);
    const spent = inside.filter(t => t.type === 'expense'), total = list => list.reduce((a, t) => a + t.amount, 0);
    const income = total(inside.filter(t => t.type === 'income')), out = total(spent);
    [...$('span').children].forEach(b => b.classList.toggle('on', b.dataset.v === span));
    $('spanTitle').textContent = r.title; $('spanNext').disabled = shift >= 0;

    const nums = el('div', 'trio');
    [['Pemasukan', income, 'in'], ['Pengeluaran', out, 'out'], ['Selisih', income - out, income < out ? 'out' : '']].forEach(([name, v, cls]) => {
      const c = el('div'); c.append(el('div', 'mute', name), el('div', 'num ' + cls, rp(v))); nums.append(c);
    });
    const parts = [nums];
    if (span !== 'day') {
      const days = Array.from({ length: Ledger.daysBetween(r.start, r.end) + 1 }, (_, i) => {
        const d = Ledger.addDays(r.start, i); return { d, v: total(spent.filter(t => t.date === d)) };
      });
      const n = days.length, W = 300, H = 100, max = Math.max(1, ...days.map(x => x.v)), read = el('div', 'mute', 'Arahkan ke grafik untuk melihat harinya.');
      const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), cursor = document.createElementNS(NS, 'line'), line = document.createElementNS(NS, 'polyline');
      const xAt = i => (n > 1 ? i / (n - 1) * W : W / 2), yAt = v => H - 4 - (v / max) * (H - 8);
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'line');
      line.setAttribute('points', days.map((x, i) => `${xAt(i)},${yAt(x.v)}`).join(' ')); line.setAttribute('fill', 'none'); line.setAttribute('vector-effect', 'non-scaling-stroke');
      cursor.setAttribute('class', 'cursor'); cursor.setAttribute('y1', 0); cursor.setAttribute('y2', H); cursor.setAttribute('vector-effect', 'non-scaling-stroke'); cursor.style.display = 'none';
      svg.append(line, cursor);
      const select = i => {
        cursor.setAttribute('x1', xAt(i)); cursor.setAttribute('x2', xAt(i)); cursor.style.display = '';
        read.textContent = `${dm(days[i].d)}: ${rp(days[i].v)}`;
      };
      // Hover (atau geser di HP) membaca titik terdekat, seperti grafik di Reports
      const move = ev => {
        if (n < 2) return select(0);
        const r = svg.getBoundingClientRect();
        select(Math.max(0, Math.min(n - 1, Math.round((ev.clientX - r.left) / r.width * (n - 1)))));
      };
      svg.style.touchAction = 'pan-y'; svg.onpointermove = move; svg.onpointerdown = move;
      const chart = el('div', 'lineWrap'), axis = el('div', 'lineAx');
      axis.append(el('span', '', dm(days[0].d)), el('span', '', dm(days[n - 1].d)));
      chart.append(svg, axis);
      parts.push(chart, read);
    }
    parts.push(el('div', 'mute', `${spent.length} pengeluaran`));
    $('homeRange').replaceChildren(...parts);

    const groups = {};
    spent.forEach(t => { const g = cat(t.category_id).grp || 'Others'; groups[g] = (groups[g] || 0) + t.amount; });
    const top = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 3);
    $('homeTop').replaceChildren(head('Top Spending', 'Reports', 'report'), ...(top.length ? top.map(([name, v], i) => {
      const card = el('div', 'card'), line = el('div', 'line');
      line.append(el('div', '', `${Charts.icon(name, name)} ${name}`), el('div', 'num', rp(v)));
      card.append(line, bar(v / top[0][1], `var(--c${i + 1})`)); return card;
    }) : [el('p', 'mute', 'Belum ada pengeluaran di rentang ini.')]));
  }

  $('span').onclick = e => { const v = e.target.closest('button') && e.target.closest('button').dataset.v; if (v) { span = v; shift = 0; render(); } };
  $('spanPrev').onclick = () => { shift--; render(); };
  $('spanNext').onclick = () => { if (shift < 0) { shift++; render(); } };
  $('seeAll').onclick = () => ctx.openHistory({});
  $('homeTabs').onclick = e => { const b = e.target.closest('button'); if (b) tab(b.dataset.p); };
  addEventListener('resize', fit);
  wide.addEventListener('change', arrange);
  return { render, fit };
};
