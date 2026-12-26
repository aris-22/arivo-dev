/**
 * Laporan bulanan Arivo: PDF periode gajian yang baru selesai, dikirim ke email pemilik
 * dan disimpan di folder "Laporan" di samping Google Sheets ini.
 * Jalankan aktifkanLaporan() sekali. Tidak ada alamat email atau id di kode ini.
 */
const GAJIAN = 30; // samakan dengan tanggal gajian di Settings; 1 = bulan kalender

function aktifkanLaporan() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'laporanBulanan').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('laporanBulanan').timeBased().onMonthDay(1).atHour(7).inTimezone('Asia/Jakarta').create();
}

function laporanBulanan() {
  const today = ymd_(new Date()), r = hitungLaporan_(read_('transaksi').filter(t => t.tanggal && !t.dihapus), state_() || {}, today, GAJIAN);
  const name = 'Arivo Report ' + r.bulan + '.pdf';
  const pdf = Utilities.newBlob(htmlLaporan_(r), 'text/html', 'laporan.html').getAs('application/pdf').setName(name);
  let url = '', masalah = null;
  try { url = simpanLaporan_(name, pdf); } catch (e) { masalah = e; } // email tetap terkirim walau Drive bermasalah
  GmailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Arivo Report ' + r.judul, ringkas_(r) + (url ? '\n\nPDF: ' + url : ''), { attachments: [pdf], name: 'Arivo', htmlBody: htmlEmail_(r, url) });
  if (masalah) throw masalah;
}
function simpanLaporan_(name, pdf) {
  const folder = subFolder_('Laporan'), old = folder.getFilesByName(name);
  while (old.hasNext()) old.next().setTrashed(true); // laporan periode yang sama diganti
  return folder.createFile(pdf).getUrl();
}
// Folder di dalam folder tempat Google Sheets ini berada, dibuat bila belum ada
function subFolder_(nama) {
  const parents = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).getParents();
  if (!parents.hasNext()) throw new Error('Google Sheets Arivo belum berada di dalam folder');
  const induk = parents.next(), ada = induk.getFoldersByName(nama);
  return ada.hasNext() ? ada.next() : induk.createFolder(nama);
}

// ---------- Hitungan (murni, bisa diuji di Node) ----------
const iso_ = d => d.toISOString().slice(0, 10);
const geser_ = (month, n) => iso_(new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1))).slice(0, 7);
const hariKe_ = (month, day) => month + '-' + pad_(Math.min(day, new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate()));
const tambah_ = (date, n) => iso_(new Date(Date.parse(date) + n * 864e5));
const periode_ = (date, day) => day > 1 && date >= hariKe_(date.slice(0, 7), day) ? geser_(date.slice(0, 7), 1) : date.slice(0, 7);
const rentang_ = (month, day) => day > 1 ? { start: hariKe_(geser_(month, -1), day), end: tambah_(hariKe_(month, day), -1) } : { start: month + '-01', end: hariKe_(month, 31) };
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tgl_ = d => +d.slice(8) + ' ' + BULAN[+d.slice(5, 7) - 1].slice(0, 3) + ' ' + d.slice(0, 4);
const judul_ = m => BULAN[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4);
const rp_ = n => (n < 0 ? '-' : '') + 'Rp' + String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+$)/g, '.');
const persen_ = (a, b) => b ? Math.round(a / b * 100) + '%' : '-';
const banding_ = (a, b) => !b ? '-' : Math.round(Math.abs(a - b) / b * 100) === 0 ? 'sama' : (a > b ? 'naik ' : 'turun ') + Math.round(Math.abs(a - b) / b * 100) + '%';

// Sama dengan Ledger.summaryTxs di aplikasi: mutasi tabungan bukan pemasukan/pengeluaran
function ringkasTabungan_(tx, state) {
  const low = s => String(s || '').trim().toLowerCase(), names = (state.goals || []).map(g => low(g.name));
  const linked = (state.goals || []).map(g => ((state.accounts || []).find(a => a.id === g.account_id) || {}).name).filter(Boolean);
  const save = (t, v) => Object.assign({}, t, { jenis: 'save', nominal: v });
  return tx.map(t => {
    const tags = String(t.tag || '').split(','); // talangan kantor dan penggantiannya bukan pengeluaran/pemasukan
    if ((t.jenis === 'expense' && tags.indexOf('talangan') >= 0) || (t.jenis === 'income' && tags.indexOf('ganti') >= 0)) return Object.assign({}, t, { jenis: 'claim' });
    if (t.jenis === 'transfer') { const d = (linked.indexOf(t.ke_akun) >= 0 ? 1 : 0) - (linked.indexOf(t.akun) >= 0 ? 1 : 0); return d ? save(t, d * t.nominal) : t; }
    if (t.jenis === 'expense' && t.kategori === 'Emergency Fund' && linked.indexOf(t.akun) < 0) return save(t, t.nominal);
    if (t.jenis === 'income' && names.indexOf(low(t.vendor)) >= 0) return save(t, -t.nominal);
    return t;
  });
}
function hitungLaporan_(tx, state, today, day) {
  const asli = tx; // saldo tetap dihitung dari baris asli
  tx = ringkasTabungan_(tx, state);
  const m = geser_(periode_(today, day), -1), { start, end } = rentang_(m, day), low = s => String(s).toLowerCase();
  const total = list => list.reduce((a, t) => a + t.nominal, 0), of = (type, month) => tx.filter(t => t.jenis === type && periode_(t.tanggal, day) === month);
  const cats = state.categories || [], grp = t => (cats.find(c => c.kind === t.jenis && low(c.name) === low(t.kategori)) || {}).grp || 'Others';
  const spent = of('expense', m), earned = of('income', m), before = of('expense', geser_(m, -1));
  const sums = (list, key) => {
    const o = {}; list.forEach(t => { const k = key(t) || '-'; o[k] = o[k] || { nama: k, n: 0, v: 0 }; o[k].n++; o[k].v += t.nominal; });
    return Object.keys(o).map(k => o[k]).sort((a, b) => b.v - a.v);
  };
  const lalu = sums(before, grp), groups = sums(spent, grp).map(g => Object.assign(g, { lalu: (lalu.find(x => x.nama === g.nama) || { v: 0 }).v, isi: sums(spent.filter(t => grp(t) === g.nama), t => t.kategori) }));
  const saldo = {}; (state.accounts || []).forEach(a => saldo[a.name] = a.opening || 0);
  const add = (name, v) => { if (name) saldo[name] = (saldo[name] || 0) + v; };
  asli.forEach(t => {
    if (t.jenis === 'income' || t.jenis === 'adjust') add(t.akun, t.nominal);
    else if (t.jenis === 'transfer') { add(t.akun, -t.nominal); add(t.ke_akun, t.nominal); } else add(t.akun, -t.nominal);
  });
  const budgets = (state.budgets || []).filter(b => b.scope !== 'bucket').map(b => {
    const v = total(spent.filter(t => b.scope === 'total' || (b.scope === 'group' ? grp(t) === b.name : low(t.kategori) === low(b.name))));
    return { nama: b.scope === 'total' ? 'Total pengeluaran' : b.name, batas: b.amount, v };
  });
  const bills = (state.bills || []).filter(b => b.due <= end).map(b => {
    const at = [0, -1].map(n => hariKe_(geser_(end.slice(0, 7), n), +b.due.slice(8))).find(d => d >= start && d <= end), due = b.monthly ? at : b.due >= start ? b.due : '';
    const paid = due && tx.find(t => t.tagihan_id === b.id && t.bulan_tagihan === due.slice(0, 7));
    return due && due >= b.due && { nama: b.name, due, v: b.amount, status: paid ? 'Dibayar ' + tgl_(paid.tanggal) : 'Belum dibayar' };
  }).filter(Boolean);
  const assets = (state.assets || []).map(a => { const lot = a.type === 'stock' ? 100 : 1; return { nama: a.name, v: a.qty * lot * a.price, modal: a.qty * lot * a.buy }; });
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 864e5) + 1, masuk = total(earned), keluar = total(spent), keluarLalu = total(before), masukLalu = total(of('income', geser_(m, -1)));
  const naik = groups.map(g => ({ nama: g.nama, d: g.v - g.lalu })).sort((a, b) => b.d - a.d)[0], lewat = budgets.filter(b => b.v > b.batas), others = groups.find(g => g.nama === 'Others');
  const temuan = [
    masuk ? (keluar > masuk ? 'Pengeluaran melebihi pemasukan sebesar ' + rp_(keluar - masuk) + '.' : 'Tersisa ' + rp_(masuk - keluar) + ' (' + persen_(masuk - keluar, masuk) + ' dari pemasukan).') : 'Tidak ada pemasukan yang tercatat.',
    groups[0] && 'Pengeluaran terbesar: ' + groups[0].nama + ' ' + rp_(groups[0].v) + ' (' + persen_(groups[0].v, keluar) + ').',
    keluarLalu && naik && naik.d > 0 && 'Kenaikan terbesar: ' + naik.nama + ' ' + rp_(naik.d) + ' dibanding periode lalu.',
    lewat.length && 'Anggaran yang terlewati: ' + lewat.map(b => b.nama + ' (' + rp_(b.v - b.batas) + ')').join(', ') + '.',
    others && others.v > keluar * .1 && persen_(others.v, keluar) + ' pengeluaran masih berkategori Others. Rapikan supaya laporan lebih akurat.'
  ].filter(Boolean);
  return { bulan: m, judul: judul_(m), start, end, days, masuk, keluar, masukLalu, keluarLalu, tabung: total(of('save', m)), temuan, groups, budgets, bills, assets, today,
    vendors: sums(spent, t => t.vendor || t.kategori).slice(0, 15), akun: sums(spent, t => t.akun), sumber: sums(earned, t => t.kategori), besar: spent.slice().sort((a, b) => b.nominal - a.nominal).slice(0, 10),
    tren: [5, 4, 3, 2, 1, 0].map(n => { const x = geser_(m, -n); return { nama: judul_(x), masuk: total(of('income', x)), keluar: total(of('expense', x)) }; }),
    saldo: Object.keys(saldo).map(n => ({ nama: n, v: saldo[n] })).sort((a, b) => b.v - a.v),
    semua: asli.filter(t => t.tanggal >= start && t.tanggal <= end).sort((a, b) => a.tanggal.localeCompare(b.tanggal)) };
}

// ---------- Tampilan ----------
const esc_ = s => String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ringkas_ = r => 'Arivo Report ' + r.judul + ' (' + tgl_(r.start) + ' - ' + tgl_(r.end) + ')\nPemasukan ' + rp_(r.masuk) + '\nPengeluaran ' + rp_(r.keluar) + '\nSelisih ' + rp_(r.masuk - r.keluar) + '\n\n' + r.temuan.map(t => '- ' + t).join('\n');

function kotak_(r) {
  const box = (n, v, note, color) => '<td width="33%" style="background:#eef3f8;padding:12px;border:4px solid #ffffff"><div style="font-size:11px;color:#52627a">' + n + '</div><div style="font-size:18px;font-weight:bold;color:' + color + '">' + rp_(v) + '</div><div style="font-size:10px;color:#52627a">' + note + '</div></td>';
  const net = r.masuk - r.keluar;
  return '<table width="100%" cellspacing="0" cellpadding="0"><tr>' + box('Pemasukan', r.masuk, banding_(r.masuk, r.masukLalu) + ' dari periode lalu', '#0b7a57') + box('Pengeluaran', r.keluar, banding_(r.keluar, r.keluarLalu) + ' dari periode lalu', '#b3362b') + box('Selisih', net, persen_(r.keluar, r.masuk) + ' pemasukan terpakai', net < 0 ? '#b3362b' : '#071d3b') + '</tr></table>';
}
function htmlEmail_(r, url) {
  return '<div style="font-family:Arial,sans-serif;color:#071d3b;max-width:600px"><h2 style="margin:0">Arivo Report ' + r.judul + '</h2><p style="color:#52627a;margin:4px 0 12px">' + tgl_(r.start) + ' - ' + tgl_(r.end) + '</p>' + kotak_(r) +
    '<ul style="padding-left:18px;line-height:1.5">' + r.temuan.map(t => '<li>' + esc_(t) + '</li>').join('') + '</ul><p>Rincian lengkap ada di PDF terlampir. ' + (url ? '<a href="' + esc_(url) + '">Buka di Google Drive</a>' : 'Salinannya belum tersimpan di Google Drive.') + '</p></div>';
}
function htmlLaporan_(r) {
  // cols: [judul, nilai(baris), rataKanan]
  const table = (rows, cols) => !rows.length ? '<p class="m">Tidak ada data.</p>' : '<table class="t" width="100%" cellspacing="0"><tr>' + cols.map(c => '<th align="' + (c[2] ? 'right' : 'left') + '">' + c[0] + '</th>').join('') + '</tr>' +
    rows.map(x => '<tr' + (x.tebal ? ' class="b"' : '') + '>' + cols.map(c => '<td align="' + (c[2] ? 'right' : 'left') + '">' + esc_(c[1](x)) + '</td>').join('') + '</tr>').join('') + '</table>';
  const batang = (v, max) => '<div style="width:' + Math.max(1, Math.round(v / max * 100)) + '%;border-top:8px solid #0f8a63;font-size:1px;line-height:1px">&nbsp;</div>'; // garis, karena Google membuang warna latar di PDF
  const top = Math.max(1, ...r.groups.map(g => g.v)), detail = [];
  r.groups.forEach(g => { detail.push({ tebal: 1, nama: g.nama, n: g.n, v: g.v, lalu: g.lalu }); g.isi.forEach(c => detail.push({ nama: '\u00a0\u00a0\u00a0' + c.nama, n: c.n, v: c.v })); });
  const cash = r.saldo.reduce((a, x) => a + x.v, 0), inv = r.assets.reduce((a, x) => a + x.v, 0), JENIS = { expense: 'Keluar', income: 'Masuk', transfer: 'Transfer', adjust: 'Sesuaikan', save: 'Tabungan' };
  const share = ['Porsi', x => persen_(x.v, r.keluar), 1], sum = ['Jumlah', x => rp_(x.v), 1], count = ['Transaksi', x => x.n, 1];
  const part = (title, note, body) => '<h2>' + title + '</h2><p class="m">' + note + '</p>' + body;
  return '<html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#071d3b;font-size:11px}h1{font-size:22px;margin:0}h2{font-size:14px;margin:20px 0 2px}.m{color:#52627a;margin:2px 0 6px}.t th{background:#eef3f8;padding:5px;font-size:10px}.t td{padding:4px 5px;border-bottom:1px solid #dbe3ec;font-size:10px}.b td{font-weight:bold}</style></head><body>' +
    '<h1>Arivo Report ' + r.judul + '</h1><p class="m">Periode ' + tgl_(r.start) + ' - ' + tgl_(r.end) + ' (' + r.days + ' hari). Dibuat ' + tgl_(r.today) + '. Transfer dan penyesuaian saldo tidak dihitung sebagai pemasukan atau pengeluaran.</p>' + kotak_(r) +
    part('Highlights', 'Temuan otomatis dari angka periode ini.', '<ul>' + r.temuan.map(t => '<li>' + esc_(t) + '</li>').join('') + '</ul>') +
    part('Spending by Group', 'Kelompok belanja dari yang terbesar.', '<table class="t" width="100%" cellspacing="0">' + r.groups.map(g => '<tr><td width="28%">' + esc_(g.nama) + '</td><td width="44%">' + batang(g.v, top) + '</td><td width="18%" align="right">' + rp_(g.v) + '</td><td width="10%" align="right">' + persen_(g.v, r.keluar) + '</td></tr>').join('') + '</table>') +
    part('Category Details', 'Tiap kelompok beserta kategorinya, dibanding periode lalu.', table(detail, [['Kategori', x => x.nama], count, sum, share, ['Periode lalu', x => x.lalu === undefined ? '' : rp_(x.lalu), 1]])) +
    part('6-Month Trend', 'Periode diberi nama bulan tempat ia berakhir.', table(r.tren, [['Periode', x => x.nama], ['Pemasukan', x => rp_(x.masuk), 1], ['Pengeluaran', x => rp_(x.keluar), 1], ['Selisih', x => rp_(x.masuk - x.keluar), 1]])) +
    part('Budget', 'Batas belanja dan pemakaiannya. Sisa minus berarti terlewati.', table(r.budgets, [['Anggaran', x => x.nama], ['Batas', x => rp_(x.batas), 1], ['Terpakai', x => rp_(x.v), 1], ['Sisa', x => rp_(x.batas - x.v), 1]])) +
    part('Bills', 'Tagihan yang jatuh tempo di periode ini.', table(r.bills, [['Tagihan', x => x.nama], ['Jatuh tempo', x => tgl_(x.due)], sum, ['Status', x => x.status]])) +
    part('Income Sources', 'Sumber uang masuk.', table(r.sumber, [['Sumber', x => x.nama], count, sum])) +
    part('Spending by Account', 'Akun tempat uang keluar.', table(r.akun, [['Akun', x => x.nama], count, sum, share])) +
    part('Top Vendors', 'Lima belas tujuan belanja terbesar.', table(r.vendors, [['Vendor', x => x.nama], count, sum, share])) +
    part('Largest Expenses', 'Sepuluh pengeluaran terbesar.', table(r.besar, [['Tanggal', x => tgl_(x.tanggal)], ['Vendor', x => x.vendor || '-'], ['Kategori', x => x.kategori], ['Jumlah', x => rp_(x.nominal), 1]])) +
    part('Balances', 'Saldo saat laporan dibuat, bukan saldo akhir periode.', table(r.saldo.concat({ tebal: 1, nama: 'Total', v: cash }), [['Akun', x => x.nama], ['Saldo', x => rp_(x.v), 1]])) +
    (r.assets.length ? part('Assets', 'Nilai memakai harga terakhir di aplikasi. Net worth ' + rp_(cash + inv) + '.', table(r.assets, [['Aset', x => x.nama], ['Nilai', x => rp_(x.v), 1], ['Untung/rugi', x => rp_(x.v - x.modal), 1]])) : '') +
    part('All Transactions', r.semua.length + ' transaksi pada periode ini.', table(r.semua, [['Tanggal', x => tgl_(x.tanggal)], ['Jenis', x => JENIS[x.jenis] || x.jenis], ['Akun', x => x.jenis === 'transfer' ? x.akun + ' ke ' + x.ke_akun : x.akun], ['Vendor', x => x.vendor || x.catatan || '-'], ['Kategori', x => x.kategori || '-'], ['Jumlah', x => rp_(x.nominal), 1]])) +
    '</body></html>';
}
