// Beranda: total saldo, ringkasan per hari/minggu/bulan, tagihan, dan insight.
// Rincian "Aman dibelanjakan per hari", dipakai Beranda dan Reports. Batas yang dipakai terbuka, satunya satu baris yang bisa diketuk.
window.SafeInfo = (() => {
  let open = false;
  return (x, goals, { el, rp, moved }) => {
    const { used, other, perDay, days } = Ledger.safeParts(x, goals);
    const line = (name, v, cls) => { const l = el('div', 'line' + (cls ? ' ' + cls : '')); l.append(el('span', '', name), el('span', 'num', rp(v))); return l; };
    const out = [];
    if (other) out.push(el('div', 'safeTitle', used.title));
    if (other && used.key === 'cash') out.push(el('div', 'safeWarn', used.left <= 0 ? '⚠️ Saldo di luar tabungan habis, walau anggaran masih ada' : '⚠️ Dibatasi saldo, bukan anggaran'));
    out.push(...used.rows.map(r => line(...r)), line(used.name, used.left, 'sum' + (used.left < 0 ? ' out' : '')), line(`Per hari, untuk ${days} hari`, perDay, 'sum'));
    if (!other) return out;
    const more = el('details', 'safeMore'), head = el('summary'), right = el('span', 'num', rp(other.left));
    if (other.key === 'cash') right.append(el('span', 'in', ' · cukup'));
    head.append(el('span', '', other.name), right); more.append(head, ...other.rows.map(r => line(...r))); more.open = open;
    more.ontoggle = () => { open = more.open; if (moved) moved(); };
    return [...out, more];
  };
})();
window.Home = function (ctx) {
  const { $, el, rp } = ctx;
  const fmt = (d, o) => new Date(d + 'T00:00').toLocaleDateString('id-ID', o);
  const dm = d => fmt(d, { day: 'numeric', month: 'short' });
  const head = (title, label, view) => {
    const row = el('div', 'headRow'), b = el('button', 'mini', label); b.type = 'button'; b.onclick = () => ctx.show(view);
    row.append(el('h2', '', title), b); return row;
  };
  const bar = (ratio, color) => { const t = el('div', 'track'), i = el('i'); i.style.width = Math.min(Math.max(ratio, 0), 1) * 100 + '%'; i.style.background = color; t.append(i); return t; };
  let openSafe = false; // rincian jatah harian terbuka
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
    const prevM = Ledger.shiftMonth(m, -1), prevStart = Ledger.periodRange(prevM, ctx.cut()).start, until = Ledger.addDays(prevStart, elapsed - 1);
    // Dibandingkan dengan jumlah hari yang sama di periode lalu supaya adil
    const before = Ledger.monthSummary(now < end ? txs.filter(t => t.period !== prevM || t.date <= until) : txs, prevM);
    const saved = txs.filter(t => t.period === m && t.type === 'save').reduce((a, t) => a + t.amount, 0);

    // Kartu utama: total saldo lalu tiga angka periode ini
    // Dana Darurat (saldo target yang diikuti) masuk Tabungan
    const safe = Ledger.safeDaily(db, sum.expense, now, start, end), { fund, held, reserved, total, budget, rest, perDay } = safe;
    const tile = (cls, name, value, note, go) => {
      const b = el('button', 'stat ' + cls); b.type = 'button'; b.onclick = go;
      b.append(el('span', 'mute', name), el('span', 'num', rp(value)), el('span', 'mute', note)); return b;
    };
    const vs = (a, b) => { const c = Ledger.change(a, b); return c === null || c === undefined || !b ? 'periode ini' : `${a >= b ? '+' : '−'}${Math.round(Math.abs(a - b) / b * 100)}% dari lalu`; };
    const list = type => () => ctx.openHistory({ type });
    const stats = el('div', 'stats');
    stats.append(tile('inc', 'Pemasukan', sum.income, vs(sum.income, before.income), list('income')),
      tile('exp', 'Pengeluaran', sum.expense, vs(sum.expense, before.expense), list('expense')),
      held.length || fund ? tile('sav', 'Tabungan', reserved, held.length > 1 ? `saldo ${held.length} akun target` : held.length ? `saldo ${(db.accounts.find(a => a.id === held[0]) || {}).name}` : 'saldo Dana Darurat', () => ctx.show('budget'))
        : tile('sav', 'Tabungan', saved, saved < 0 ? 'diambil dari tabungan' : sum.income ? `${Math.round(saved / sum.income * 100)}% pemasukan` : 'periode ini', () => ctx.show('budget')));
    const amount = el('div', 'hero', rp(total));
    $('homeAssets').replaceChildren(el('div', 'mute', 'Total saldo'), amount, stats, $('accStrip'));
    ctx.count(amount, 'assets');

    // Aman dibelanjakan (rumusnya di Ledger.safeDaily, sama dengan Reports)
    const over = budget && rest < 0, top = el('button', 'heroBtn'), label = el('div'), info = el('div', 'heroInfo' + (openSafe ? '' : ' hide'));
    top.type = 'button'; top.setAttribute('aria-expanded', openSafe); top.setAttribute('aria-controls', 'safeInfo'); info.id = 'safeInfo';
    label.append(el('div', 'mute', over ? '⚠️ Lewat anggaran' : 'Aman dibelanjakan per hari'), el('div', 'big', rp(over ? -rest : perDay)));
    top.append(label, el('span', 'mute heroMore', `${left} hari lagi`));
    info.append(...SafeInfo(safe, db.goals, { el, rp, moved: () => fit() }));
    top.onclick = () => { openSafe = !openSafe; info.classList.toggle('hide', !openSafe); top.setAttribute('aria-expanded', openSafe); fit(); };
    const parts = [top];
    if (budget) {
      const meter = el('div', 'meter'), fill = el('i', over ? 'over' : '');
      fill.style.width = Math.min(safe.spent / budget.amount, 1) * 100 + '%'; meter.append(fill);
      parts.push(meter);
    }
    $('homeHero').replaceChildren(...parts, info);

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
    const tips = [];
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

  const short = v => (v >= 1e6 ? (v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt' : Math.round(v / 1e3) + ' rb');
  // Skala grafik: paling banyak tiga hari yang jauh di atas biasanya (> 3x nilai tengah) dipotong supaya hari lain tetap terbaca
  function scaleOf(values) {
    const seen = values.filter(v => v > 0).sort((a, b) => b - a), top = seen[0] || 1;
    if (seen.length < 5) return { max: top, cut: [] };
    const limit = Math.max(seen[Math.floor(seen.length / 2)] * 3, seen[3]), max = (seen.find(v => v <= limit) || top) * 1.25;
    return top > max * 1.2 ? { max, cut: values.map((v, i) => v > max ? i : -1).filter(i => i >= 0) } : { max: top, cut: [] };
  }
  function renderRange(db, now, cat) {
    const r = rangeOf(now), inside = Ledger.summaryTxs(db).filter(t => t.date >= r.start && t.date <= r.end);
    const spent = inside.filter(t => t.type === 'expense'), total = list => list.reduce((a, t) => a + t.amount, 0);
    const income = total(inside.filter(t => t.type === 'income')), out = total(spent);
    [...$('span').children].forEach(b => b.classList.toggle('on', b.dataset.v === span));
    $('spanTitle').textContent = r.title; $('spanNext').disabled = shift >= 0;

    // Periode berjalan: pemasukan dan pengeluaran sudah ada di kartu atas, jadi cukup selisihnya
    const same = span === 'month' && shift === 0, nums = el('div', same ? 'solo1' : 'trio');
    [['Pemasukan', income, 'in'], ['Pengeluaran', out, 'out'], ['Selisih', income - out, income < out ? 'out' : '']].slice(same ? 2 : 0).forEach(([name, v, cls]) => {
      const c = el('div'); c.append(el('div', 'mute', name), el('div', 'num ' + cls, rp(v))); nums.append(c);
    });
    const parts = [nums];
    if (span !== 'day') {
      const days = Array.from({ length: Ledger.daysBetween(r.start, r.end) + 1 }, (_, i) => {
        const d = Ledger.addDays(r.start, i); return { d, v: total(spent.filter(t => t.date === d)) };
      });
      const n = days.length, W = 300, H = 100, { max, cut } = scaleOf(days.map(x => x.v)), read = el('div', 'mute', matchMedia('(hover:none)').matches ? 'Geser di grafik untuk melihat harinya.' : 'Arahkan ke grafik untuk melihat harinya.');
      const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'bars');
      const slot = W / n, bw = Math.max(1, slot * 0.7);
      const bars = days.map((x, i) => {
        const g = document.createElementNS(NS, 'g'), h = x.v ? Math.max(Math.min(x.v / max, 1) * (H - 6), 2) : 0;
        const piece = (y, size) => { const r = document.createElementNS(NS, 'rect'); r.setAttribute('x', i * slot + (slot - bw) / 2); r.setAttribute('y', y); r.setAttribute('width', bw); r.setAttribute('height', size); r.setAttribute('rx', 1); g.append(r); };
        if (cut.includes(i)) { piece(H - h, 9); piece(H - h + 13, h - 13); } else piece(H - h, h); // celah menandai batang yang dipotong
        svg.append(g); return g;
      });
      // Nominal di atas batang yang dipotong; yang berdekatan naik ke baris berikutnya
      const tags = el('div', 'barTags'), rows = [];
      cut.forEach(i => {
        const at = (i + .5) / n * 100; let row = 0; while (rows.some(r => r.row === row && Math.abs(r.at - at) < 16)) row++;
        rows.push({ row, at });
        const tag = el('span', '', window.PRIVATE ? '•••' : short(days[i].v)); tag.style.bottom = row * 13 + 'px';
        if (at < 8) tag.style.left = i / n * 100 + '%'; else if (at > 92) tag.style.right = 0; else { tag.style.left = at + '%'; tag.style.transform = 'translateX(-50%)'; }
        tags.append(tag);
      });
      if (rows.length) tags.style.height = (Math.max(...rows.map(r => r.row)) + 1) * 13 + 'px';
      const select = i => {
        bars.forEach((b, k) => b.classList.toggle('on', k === i));
        read.textContent = `${dm(days[i].d)}: ${rp(days[i].v)}`;
      };
      // Hover (atau geser di HP) membaca batang terdekat, seperti grafik di Reports
      const move = ev => {
        const r = svg.getBoundingClientRect();
        select(Math.max(0, Math.min(n - 1, Math.floor((ev.clientX - r.left) / r.width * n))));
      };
      svg.style.touchAction = 'pan-y'; svg.onpointermove = move; svg.onpointerdown = move;
      const chart = el('div', 'lineWrap'), axis = el('div', 'lineAx');
      axis.append(el('span', '', dm(days[0].d)), el('span', '', dm(days[n - 1].d)));
      if (rows.length) chart.append(tags);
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
