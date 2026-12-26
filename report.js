// Laporan PDF: semua isi menu Reports ditambah saldo, anggaran, tagihan, target, dan aset, lengkap dengan penjelasan.
window.Report = function (ctx) {
  const { rp } = ctx;
  const load = () => window.jspdf ? Promise.resolve() : new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = 'vendor/jspdf.umd.min.js'; s.onload = ok; s.onerror = () => { s.remove(); fail(new Error('pustaka PDF tidak termuat')); }; document.head.append(s);
  });
  const fmt = (d, o) => new Date(d + 'T00:00').toLocaleDateString('id-ID', o || { day: 'numeric', month: 'short', year: 'numeric' });
  // Huruf bawaan PDF hanya Latin-1: ganti simbol, buang emoji
  const clean = t => String(t ?? '').replace(/→/g, '->').replace(/[−–—]/g, '-').replace(/↑/g, 'naik ').replace(/↓/g, 'turun ').replace(/…/g, '...').replace(/•/g, '*').replace(/[\u00a0\u202f]/g, ' ').replace(/[^\x20-\x7e\xa1-\xff\n]/g, '').replace(/ {2,}/g, ' ').trim();
  const COLORS = [[42, 120, 214], [235, 104, 52], [27, 175, 122], [237, 161, 0], [232, 123, 164], [152, 160, 155]];
  const sum = list => list.reduce((a, t) => a + t.amount, 0);
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '-';

  function build() {
    const { m, prevM, custom, start, end, prevStart, prevEnd, trendM, all, data, txs, sample } = ctx.data(), db = ctx.db(), cut = ctx.cut(), today = ctx.today();
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), L = 14, W = 182;
    let y = 16, no = 0;
    const room = h => { if (y + h > 282) { doc.addPage(); y = 16; return true; } return false; };
    const text = (t, size, o = {}) => {
      doc.setFont('helvetica', o.bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...(o.color || [7, 29, 59]));
      doc.splitTextToSize(clean(t), o.width || W).forEach(line => { room(size * .45); doc.text(line, o.x || L, y); y += size * .45; });
    };
    const section = (title, explain) => { room(30); y += 6; text(`${++no}. ${title}`, 13, { bold: true }); y += .5; text(explain, 9, { color: [82, 98, 122] }); y += 2; };
    // Tabel sederhana: lebar kolom dalam mm, kolom di right rata kanan
    const table = (head, rows, widths, right = []) => {
      const draw = (cells, bold) => {
        doc.setFontSize(8.5); doc.setFont('helvetica', bold ? 'bold' : 'normal');
        const wrapped = cells.map((c, i) => doc.splitTextToSize((/^ /.test(c) ? '     ' : '') + clean(c), widths[i] - 3)), h = Math.max(...wrapped.map(w => w.length)) * 3.8 + 2;
        if (room(h) && !bold) draw(head, true);
        doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(8.5); doc.setTextColor(7, 29, 59);
        if (bold) { doc.setFillColor(236, 241, 247); doc.rect(L, y - 3.4, W, h, 'F'); }
        let x = L;
        wrapped.forEach((w, i) => { const r = right.includes(i); w.forEach((line, j) => doc.text(line, r ? x + widths[i] - 1.5 : x + 1.5, y + j * 3.8, r ? { align: 'right' } : {})); x += widths[i]; });
        y += h; doc.setDrawColor(219, 227, 236); doc.line(L, y - 3.6, L + W, y - 3.6);
      };
      room(22); y += 2; draw(head, true);
      if (!rows.length) text('Tidak ada data.', 9, { color: [82, 98, 122] }); else rows.forEach(r => draw(r));
    };
    const cat = id => data.categories.find(c => c.id === id) || {}, grp = t => cat(t.category_id).grp || 'Others';
    const accName = (d, id) => (d.accounts.find(a => a.id === id) || {}).name || '-';
    const mine = txs.filter(t => t.period === m), spent = mine.filter(t => t.type === 'expense'), earned = mine.filter(t => t.type === 'income');
    const income = sum(earned), out = sum(spent), net = income - out, saved = sum(mine.filter(t => t.type === 'save'));
    const length = Ledger.daysBetween(start, end) + 1, elapsed = today > end ? length : today < start ? 0 : Ledger.daysBetween(start, today) + 1;
    const partial = elapsed > 0 && elapsed < length, prevUntil = partial ? Ledger.addDays(prevStart, elapsed - 1) : '9999';
    const prevAll = txs.filter(t => t.period === prevM && t.date <= prevUntil), prevOut = sum(prevAll.filter(t => t.type === 'expense')), prevIn = sum(prevAll.filter(t => t.type === 'income'));
    const days = Array.from({ length: elapsed }, (_, i) => { const d = Ledger.addDays(start, i); return { d, v: sum(spent.filter(t => t.date === d)) }; });
    const change = (a, b) => !b ? 'tidak ada pembanding' : Math.round(Math.abs(a - b) / b * 100) === 0 ? 'sama' : `${a > b ? 'naik' : 'turun'} ${Math.round(Math.abs(a - b) / b * 100)}%`;

    text('Arivo - Laporan Keuangan', 19, { bold: true }); y += 1;
    text(`Periode ${fmt(start)} - ${fmt(end)} (${length} hari, ${elapsed} hari berjalan). Dibuat ${fmt(today)}.`, 10, { color: [82, 98, 122] });
    if (sample || db.transactions.some(t => t.demo)) { y += 1; text('Catatan: laporan ini memakai data contoh/uji, bukan hanya catatan Anda.', 9, { color: [179, 54, 43] }); }

    section('Ringkasan periode', 'Gambaran besar uang masuk dan keluar. Transfer antar akun dan penyesuaian saldo tidak dihitung. ' + (partial ? `Pembanding adalah ${elapsed} hari pertama periode sebelumnya.` : 'Pembanding adalah seluruh periode atau rentang sebelumnya dengan panjang yang sama.'));
    table(['Item', 'Nilai', 'Dibanding lalu', 'Artinya'], [
      ['Pemasukan', rp(income), change(income, prevIn), 'Semua uang masuk yang dicatat pada periode ini.'],
      ['Pengeluaran', rp(out), change(out, prevOut), 'Semua belanja dan pembayaran pada periode ini.'],
      ['Selisih', rp(net), '-', net >= 0 ? 'Pemasukan masih menutup pengeluaran.' : 'Pengeluaran melebihi pemasukan.'],
      ['Rasio terpakai', pct(out, income), '-', 'Bagian pemasukan yang sudah dibelanjakan.'],
      ['Ditabung', rp(saved), '-', 'Setoran dikurangi penarikan target tabungan; bukan pengeluaran.']
    ], [30, 34, 30, 88], [1]);

    const about = { 'Rutin per hari': 'Rata-rata belanja harian tanpa sewa dan dana darurat.', 'Perkiraan akhir': 'Proyeksi total pengeluaran di akhir periode bila pola berlanjut, ditambah tagihan yang belum dibayar.', 'Aman per hari': 'Saldo di luar akun target tabungan, dikurangi tagihan yang belum dibayar, dibagi sisa hari. Dibatasi sisa anggaran bila ada.', 'Hari tanpa belanja': 'Jumlah hari tanpa satu pun pengeluaran.' };
    const kpis = [...document.querySelectorAll('#kpis .card')].map(c => [...c.children].map(x => x.textContent));
    if (kpis.length) {
      section('Indikator harian', 'Angka bantu untuk mengatur belanja sampai gajian berikutnya.');
      table(['Indikator', 'Nilai', 'Keterangan', 'Artinya'], kpis.map(([n, v, note]) => [clean(n), v, note, about[clean(n)] || '']), [34, 30, 40, 78], [1]);
    }

    section('Insight dan rekomendasi', 'Temuan otomatis dari pola transaksi periode ini. Ini saran hitungan, bukan nasihat keuangan.');
    const tips = [...document.querySelectorAll('#tips .tip')].map(t => t.lastElementChild.textContent);
    (tips.length ? tips : ['Belum ada insight untuk periode ini.']).forEach(t => { text('- ' + t, 9.5); y += 1; });

    section('Pengeluaran per hari', 'Setiap batang adalah total belanja satu hari; makin tinggi makin besar. Dipakai untuk melihat hari yang boros (Cash Flow, Spending Calendar, Spending Pace).');
    const max = Math.max(1, ...days.map(x => x.v)), top = days.reduce((a, b) => b.v > a.v ? b : a, { d: start, v: 0 });
    room(40);
    days.forEach((x, i) => { const w = W / length, h = x.v / max * 28; doc.setFillColor(235, 104, 52); if (h) doc.rect(L + i * w + w * .1, y + 28 - h, w * .8, h, 'F'); });
    doc.setDrawColor(152, 160, 155); doc.line(L, y + 28, L + W, y + 28); y += 33;
    text(`${fmt(start, { day: 'numeric', month: 'short' })} sampai ${fmt(end, { day: 'numeric', month: 'short' })}. Hari terbesar: ${top.v ? fmt(top.d) + ', ' + rp(top.v) : '-'}. Rata-rata ${rp(elapsed ? Math.round(out / elapsed) : 0)} per hari. ${days.filter(x => !x.v).length} hari tanpa belanja.`, 9);

    section('Pola hari dalam seminggu', 'Rata-rata belanja rutin tiap nama hari (tanpa sewa dan dana darurat). Hari teratas adalah hari yang paling perlu diwaspadai.');
    const names = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'], routine = t => !['Rent', 'Emergency Fund'].includes(cat(t.category_id).name);
    table(['Hari', 'Jumlah hari', 'Total rutin', 'Rata-rata'], names.map((n, i) => {
      const ds = days.filter(x => (new Date(x.d + 'T00:00').getDay() + 6) % 7 === i).map(x => x.d), v = sum(spent.filter(t => ds.includes(t.date) && routine(t)));
      return [n, String(ds.length), rp(v), rp(ds.length ? Math.round(v / ds.length) : 0)];
    }), [50, 32, 50, 50], [1, 2, 3]);

    const groupSum = list => list.reduce((o, t) => { o[grp(t)] = (o[grp(t)] || 0) + t.amount; return o; }, {});
    const until = elapsed < length ? Ledger.addDays(prevStart, Math.max(elapsed, 1) - 1) : prevEnd;
    const nowG = groupSum(spent), prevG = groupSum(prevAll.filter(t => t.type === 'expense' && t.date <= until));
    section('Perubahan per kelompok (Category Movers)', `Membandingkan ${elapsed < length ? elapsed + ' hari pertama' : 'seluruh'} periode ini dengan rentang yang sama di periode lalu. Nilai plus berarti belanja bertambah.`);
    table(['Kelompok', 'Periode lalu', 'Sekarang', 'Perubahan'], [...new Set([...Object.keys(nowG), ...Object.keys(prevG)])]
      .map(n => [n, prevG[n] || 0, nowG[n] || 0]).sort((a, b) => Math.abs(b[2] - b[1]) - Math.abs(a[2] - a[1]))
      .map(([n, p, c]) => [n, rp(p), rp(c), (c > p ? '+' : '') + rp(c - p)]), [62, 40, 40, 40], [1, 2, 3]);

    section('Rincian pengeluaran per kategori', 'Porsi tiap kelompok dari total pengeluaran. Lima kelompok terbesar diberi warna, sisanya abu-abu. Di bawah tiap kelompok tercantum kategorinya.');
    const groups = Object.entries(nowG).sort((a, b) => b[1] - a[1]);
    if (groups.length) {
      room(58);
      const cx = L + 30, cy = y + 27, r = 26, color = i => COLORS[Math.min(i, 5)];
      let at = 0;
      groups.forEach(([, v], i) => { // irisan digambar sebagai segitiga kecil
        const next = at + v / out, steps = Math.max(1, Math.ceil((next - at) * 90)); doc.setFillColor(...color(i)); doc.setDrawColor(...color(i)); doc.setLineWidth(.1);
        const pt = f => [cx + r * Math.sin(f * 2 * Math.PI), cy - r * Math.cos(f * 2 * Math.PI)];
        for (let k = 0; k < steps; k++) doc.triangle(cx, cy, ...pt(at + (next - at) * k / steps), ...pt(at + (next - at) * (k + 1) / steps), 'FD');
        at = next;
      });
      doc.setLineWidth(.2); doc.setFontSize(9); doc.setTextColor(7, 29, 59); doc.setFont('helvetica', 'normal');
      groups.slice(0, 6).forEach(([n, v], i) => {
        doc.setFillColor(...color(i)); doc.rect(L + 68, y + 8 + i * 7, 3, 3, 'F');
        doc.text(clean(i === 5 && groups.length > 6 ? `Lainnya (${groups.length - 5} kelompok)` : `${n}: ${rp(v)} (${pct(v, out)})`), L + 73, y + 10.8 + i * 7);
      });
      y += 60;
    }
    const catRows = [];
    groups.forEach(([g, v]) => {
      const inside = spent.filter(t => grp(t) === g), per = inside.reduce((o, t) => { const n = cat(t.category_id).name || g; (o[n] = o[n] || []).push(t); return o; }, {});
      catRows.push([g.toUpperCase(), String(inside.length), rp(v), pct(v, out)]);
      Object.entries(per).sort((a, b) => sum(b[1]) - sum(a[1])).forEach(([n, l]) => catRows.push([' - ' + n, String(l.length), rp(sum(l)), pct(sum(l), out)]));
    });
    table(['Kelompok / kategori', 'Transaksi', 'Jumlah', 'Porsi'], catRows, [92, 24, 42, 24], [1, 2, 3]);

    const per = (list, key, total) => Object.entries(list.reduce((o, t) => { const k = key(t); o[k] = o[k] || [0, 0]; o[k][0]++; o[k][1] += t.amount; return o; }, {}))
      .sort((a, b) => b[1][1] - a[1][1]).map(([k, [n, v]]) => [k, String(n), rp(v), pct(v, total)]);
    section('Pengeluaran per akun', 'Menunjukkan dari akun atau dompet mana uang paling banyak keluar.');
    table(['Akun', 'Transaksi', 'Jumlah', 'Porsi'], per(spent, t => accName(data, t.account_id), out), [92, 24, 42, 24], [1, 2, 3]);
    section('Pengeluaran per vendor', 'Tempat atau penerima dengan total belanja terbesar (maksimal 20).');
    table(['Vendor', 'Transaksi', 'Jumlah', 'Porsi'], per(spent, t => t.vendor || '(tanpa vendor)', out).slice(0, 20), [92, 24, 42, 24], [1, 2, 3]);
    section('Pemasukan per kategori', 'Sumber uang masuk pada periode ini.');
    table(['Sumber', 'Transaksi', 'Jumlah', 'Porsi'], per(earned, t => cat(t.category_id).name || '-', income), [92, 24, 42, 24], [1, 2, 3]);

    section('Tren 6 bulan', 'Pemasukan dan pengeluaran enam periode terakhir, untuk melihat arah keuangan. Periode diberi nama bulan tempat ia berakhir.');
    table(['Periode', 'Pemasukan', 'Pengeluaran', 'Selisih'], [5, 4, 3, 2, 1, 0].map(n => {
      const x = Ledger.shiftMonth(trendM, -n), s = Ledger.monthSummary(all, x);
      return [fmt(x + '-15', { month: 'long', year: 'numeric' }), rp(s.income), rp(s.expense), rp(s.income - s.expense)];
    }), [56, 42, 42, 42], [1, 2, 3]);

    section('Transaksi terbesar', 'Lima pengeluaran paling besar pada periode ini.');
    table(['Tanggal', 'Vendor', 'Kategori', 'Nominal'], [...spent].sort((a, b) => b.amount - a.amount).slice(0, 5).map(t => [fmt(t.date), t.vendor || '-', cat(t.category_id).name || '-', rp(t.amount)]), [30, 66, 50, 36], [3]);

    const own = id => (db.categories.find(c => c.id === id) || {});
    section('Saldo akun', 'Saldo tiap akun saat laporan dibuat (bukan saldo akhir periode), diurutkan dari yang terbesar.');
    const bal = Ledger.balances(db.accounts, db.transactions), totalBal = Object.values(bal).reduce((a, b) => a + b, 0);
    table(['Akun', 'Saldo'], [...db.accounts].sort((a, b) => bal[b.id] - bal[a.id]).map(a => [a.name, rp(bal[a.id])]).concat([['Total', rp(totalBal)]]), [120, 62], [1]);

    const bm = custom ? trendM : m; // anggaran berlaku per periode: rentang bebas memakai periode terakhirnya
    section('Anggaran', 'Batas belanja per periode yang Anda tetapkan dan pemakaiannya pada periode terakhir di laporan. Sisa minus berarti melewati batas.');
    const used = b => {
      if (b.scope === 'bucket' && b.name === 'Tabungan') return Math.max(0, sum(Ledger.summaryTxs(db).filter(t => Ledger.periodOf(t.date, cut) === bm && (t.type === 'save' || (t.type === 'expense' && Ledger.bucketOf(own(t.category_id)) === 'Tabungan')))));
      return sum(Ledger.summaryTxs(db).filter(t => t.type === 'expense' && Ledger.periodOf(t.date, cut) === bm && (b.scope === 'total' || (b.scope === 'bucket' ? Ledger.bucketOf(own(t.category_id)) === b.name : b.scope === 'group' ? own(t.category_id).grp === b.name : own(t.category_id).name === b.name))));
    };
    table(['Anggaran', 'Batas', 'Terpakai', 'Sisa'], db.budgets.map(b => { const u = used(b); return [b.scope === 'total' ? 'Total pengeluaran' : b.name, rp(b.amount), rp(u), rp(b.amount - u)]; }), [56, 42, 42, 42], [1, 2, 3]);

    section('Tagihan', 'Tagihan yang Anda catat beserta statusnya untuk periode laporan.');
    const bills = [];
    db.bills.forEach(b => Ledger.billDues(b, end).forEach(d => {
      const paid = db.transactions.find(t => t.bill_id === b.id && t.bill_month === d.month);
      if (!paid || (paid.date >= start && paid.date <= end)) bills.push([b.name, fmt(d.date), rp(b.amount), paid ? 'Dibayar ' + fmt(paid.date) : d.date < today ? 'Terlambat' : 'Belum dibayar']);
    }));
    table(['Tagihan', 'Jatuh tempo', 'Nominal', 'Status'], bills, [62, 36, 36, 48], [2]);

    section('Target tabungan', 'Dana yang sudah terkumpul untuk tiap target (kondisi saat ini).');
    table(['Target', 'Terkumpul', 'Sasaran', 'Capaian'], db.goals.map(g => { const have = Ledger.goalSaved(g, db.accounts, db.transactions); return [g.name, rp(have), g.target ? rp(g.target) : '-', pct(have, g.target)]; }), [62, 42, 42, 36], [1, 2, 3]);

    section('Aset investasi', 'Nilai investasi = jumlah x harga terakhir (1 lot saham = 100 lembar). Untung/rugi belum direalisasi. Kekayaan bersih = saldo akun + investasi.');
    const value = (a, price) => Math.round(a.qty * (a.type === 'stock' ? 100 : 1) * price), assets = db.assets || [], inv = assets.reduce((x, a) => x + value(a, a.price), 0);
    table(['Aset', 'Jumlah', 'Nilai', 'Untung/rugi', 'Harga per'], assets.map(a => [a.name, a.qty.toLocaleString('id-ID', { maximumFractionDigits: 8 }), rp(value(a, a.price)), rp(value(a, a.price) - value(a, a.buy)), fmt(a.updated)]), [50, 26, 38, 38, 30], [1, 2, 3]);
    y += 2; text(`Kekayaan bersih saat ini: ${rp(totalBal + inv)} (akun ${rp(totalBal)} + investasi ${rp(inv)}).`, 10, { bold: true });

    section('Daftar semua transaksi periode ini', 'Rincian lengkap sebagai bukti angka di atas, terbaru lebih dulu. Termasuk transfer, tabungan, dan penyesuaian.');
    const kinds = { expense: 'Keluar', income: 'Masuk', transfer: 'Transfer', save: 'Tabungan', adjust: 'Sesuaikan', claim: 'Talangan' };
    table(['Tanggal', 'Jenis', 'Akun', 'Vendor / keterangan', 'Kategori', 'Nominal'], [...mine].sort((a, b) => b.date.localeCompare(a.date)).map(t =>
      [fmt(t.date, { day: '2-digit', month: '2-digit' }), kinds[t.type], t.type === 'transfer' ? `${accName(data, t.account_id)} -> ${accName(data, t.to_account_id)}` : accName(data, t.account_id), [t.vendor, t.note].filter(Boolean).join(' - ') || '-', cat(t.category_id).name || '-', rp(t.amount)]), [15, 19, 30, 56, 34, 28], [5]);

    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(130, 140, 155); doc.text(`Arivo · ${i} / ${pages}`, 196, 290, { align: 'right' }); }
    return doc;
  }

  async function make() {
    await load();
    return ctx.save(`arivo-laporan-${ctx.data().start}_${ctx.data().end}.pdf`, build().output('blob'));
  }
  return { make };
};
