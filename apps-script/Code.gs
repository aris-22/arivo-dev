/**
 * Arivo API + pembaca email bank. Tempel di Apps Script milik Google Sheets Anda.
 * Jalankan setup() sekali, lalu Deploy > Web app (Execute as: Me, Access: Anyone).
 * Rahasia disimpan di Script Properties, bukan di kode.
 */
const SHEETS = {
  transaksi: ['id', 'tanggal', 'jenis', 'akun', 'ke_akun', 'kategori', 'vendor', 'catatan', 'nominal', 'tag', 'tagihan_id', 'bulan_tagihan', 'target_id', 'sumber', 'merchant', 'diubah', 'dihapus'],
  draf: ['id', 'tanggal', 'jam', 'jenis', 'akun', 'ke_akun', 'kategori', 'vendor', 'catatan', 'nominal', 'sumber', 'merchant', 'status', 'alasan', 'dibuat'],
  aturan: ['kata_kunci', 'vendor', 'kategori'],
  pengaturan: ['kunci', 'nilai']
};
// Aturan awal yang umum. Aturan pribadi ditambahkan langsung di tab "aturan", bukan di kode.
const DEFAULT_RULES = [
  ['kopi|coffee|kenangan|tuku', '', 'Coffee Shop'], ['spbu|pertamina|shell', 'Pertamina', 'Fuel'],
  ['alfamart|alfamidi', 'Alfamart', 'Jajan'], ['indomaret', 'Indomaret', 'Jajan'], ['shopee', 'Shopee', 'Others'],
  ['vape', '', 'E-Cigarettes & Vape'], ['barber|salon|pangkas', '', 'Salon'], ['apotek|farma', '', 'Pharmacy'],
  ['warung|warteg|resto|burger|ayam|nasi|bakso|mie|sambel|telor', '@waktu', 'Food & Beverage'],
  ['listrik|pln', 'PLN', 'Electricity'], ['pulsa|paket data|internet', '', 'Phone, Mobile & Internet']
];

// ---------- Pemasangan ----------
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(name => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, sh.getMaxRows(), SHEETS[name].length).setNumberFormat('@'); // teks apa adanya
      sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]);
      sh.setFrozenRows(1);
      if (name === 'aturan') sh.getRange(2, 1, DEFAULT_RULES.length, 3).setValues(DEFAULT_RULES);
    }
  });
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('KUNCI')) props.setProperty('KUNCI', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  if (!props.getProperty('MULAI')) props.setProperty('MULAI', ymd_(new Date())); // email sebelum hari ini diabaikan
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'scanEmail').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('scanEmail').timeBased().everyHours(1).create();
  Logger.log('Kunci API (simpan, jangan dibagikan): ' + props.getProperty('KUNCI'));
}

// ---------- API ----------
function doGet() { return json_({ ok: true, app: 'arivo' }); } // tidak memuat data

function doPost(e) {
  let body;
  const raw = String(e && e.postData && e.postData.contents || '');
  if (/^\s*arivo:/.test(raw)) return fromPhone_(raw.trim());
  try { body = JSON.parse(raw); } catch (x) { return json_({ ok: false, error: 'format' }); }
  const key = PropertiesService.getScriptProperties().getProperty('KUNCI');
  if (!key || body.key !== key) return json_({ ok: false, error: 'kunci salah' });
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const fn = ACTIONS[body.action];
    if (!fn) return json_({ ok: false, error: 'aksi tidak dikenal' });
    return json_(Object.assign({ ok: true }, fn(body)));
  } catch (x) {
    return json_({ ok: false, error: String(x && x.message || x) });
  } finally { lock.releaseLock(); }
}

const ACTIONS = {
  ping: () => ({}),
  // body: { known: { bulan: {'2026-12': sidik}, state, logos } } (opsional): yang sidiknya sama tidak dikirim ulang
  pull: b => b.known ? pullChanged_(b.known) : ({ transaksi: transactions_(), draf: drafts_(), state: state_() }),
  // body: { upsert: [baris], remove: [id], state: {..} }
  push: b => {
    const rows = read_('transaksi'), byId = {};
    rows.forEach(r => byId[r.id] = r);
    const now = new Date().toISOString(), add = [], edited = {};
    (b.upsert || []).forEach(r => {
      const clean = validate_(r), old = byId[clean.id];
      Object.assign(clean, { diubah: now, dihapus: '' });
      if (old) { Object.assign(old, clean); if (old._row) edited[old._row] = old; } else { add.push(clean); byId[clean.id] = clean; }
    });
    (b.remove || []).forEach(id => {
      const old = byId[id];
      if (old && old._row) edited[old._row] = Object.assign(old, { dihapus: now });
    });
    writeMany_('transaksi', rows, edited);
    append_('transaksi', add);
    close_((b.upsert || []).map(r => r.sumber).filter(Boolean), 'dicatat');
    if (b.state) saveState_(b.keepLogos ? Object.assign({}, b.state, { logos: (state_() || {}).logos }) : b.state);
    return { saved: (b.upsert || []).length, removed: (b.remove || []).length };
  },
  // body: { rows: [draf] }  dipakai untuk menitipkan draf dari luar (mis. asisten)
  addDrafts: b => ({ added: addDrafts_(b.rows || []) }),
  rejectDrafts: b => { close_(b.sumber || [], 'ditolak'); return {}; },
  scanEmail: () => ({ added: scan_() }),
  // body: { text: 'teks hasil baca screenshot notifikasi' }  dikirim Shortcut iPhone; teksnya tidak disimpan
  addText: b => fromText_(String(b.text || '').slice(0, 8000), new Date()),
  // body: { codes: ['BBCA'] }  harga saham IDX dari GOOGLEFINANCE (tertunda beberapa menit)
  prices: b => ({ harga: prices_(b.codes || []) })
};

function prices_(codes) {
  const list = Array.from(new Set(codes.map(c => String(c).toUpperCase()).filter(c => /^[A-Z0-9]{4}$/.test(c)))).slice(0, 50);
  if (!list.length) return {};
  const ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('harga') || ss.insertSheet('harga');
  sh.clearContents();
  sh.getRange(1, 1, list.length, 1).setValues(list.map(c => [c]));
  sh.getRange(1, 2, list.length, 1).setFormulas(list.map(c => ['=IFERROR(GOOGLEFINANCE("IDX:' + c + '"),"")']));
  SpreadsheetApp.flush();
  const out = {};
  sh.getRange(1, 2, list.length, 1).getValues().forEach((v, i) => { if (Number(v[0]) > 0) out[list[i]] = Number(v[0]); });
  return out;
}

const md5_ = s => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8));
// Sidik dihitung dari isi sheet, jadi suntingan langsung di sheet juga ketahuan
function pullChanged_(known) {
  const groups = {}, bulan = {}, had = known.bulan || {}, st = state_();
  transactions_().forEach(r => { const m = /^\d{4}-\d{2}-/.test(r.tanggal) ? r.tanggal.slice(0, 7) : 'lain'; (groups[m] = groups[m] || []).push(r); });
  Object.keys(groups).forEach(m => bulan[m] = md5_(JSON.stringify(groups[m])));
  const send = Object.keys(groups).filter(m => m === 'lain' || had[m] !== bulan[m]);
  const out = { transaksi: [].concat.apply([], send.map(m => groups[m])), bulan, draf: drafts_(), ada: !!st, sidik: {} };
  if (!st) return out;
  const logos = st.logos || {}; delete st.logos;
  out.sidik = { state: md5_(JSON.stringify(st)), logos: md5_(JSON.stringify(logos)) };
  if (known.state !== out.sidik.state) out.state = st;
  if (known.logos !== out.sidik.logos) out.logos = logos;
  return out;
}
// Kiriman Shortcut iPhone: baris pertama "arivo:<kunci>", sisanya teks layar. Balasannya kalimat untuk notifikasi.
function fromPhone_(raw) {
  const say = t => ContentService.createTextOutput(t).setMimeType(ContentService.MimeType.TEXT);
  const key = PropertiesService.getScriptProperties().getProperty('KUNCI'), rest = raw.replace(/^arivo:\s*/, '');
  if (!key || rest.slice(0, key.length) !== key) return say('Kunci Arivo salah. Salin ulang dari Settings.');
  const text = rest.slice(key.length).trim(); // kunci boleh menempel dengan teksnya
  if (!text) return say('Arivo tersambung. Teks layarnya belum ikut terkirim.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const r = fromText_(text.slice(0, 8000), new Date());
    return say(r.added ? r.added + ' draf baru di Arivo.' : r.found ? 'Sudah pernah masuk, tidak dibuat dua kali.' : 'Tidak ada transaksi yang dikenali di layar ini.');
  } catch (x) { return say('Gagal: ' + (x && x.message || x)); } finally { lock.releaseLock(); }
}

function validate_(r) {
  const types = ['expense', 'income', 'transfer', 'adjust', 'save'];
  if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(r.tanggal)) throw new Error('tanggal tidak valid');
  if (types.indexOf(r.jenis) < 0) throw new Error('jenis tidak valid');
  const amount = Number(r.nominal);
  if (!Number.isInteger(amount) || amount === 0) throw new Error('nominal tidak valid');
  if (!r.akun) throw new Error('akun kosong');
  return Object.assign({}, r, { id: r.id || Utilities.getUuid(), nominal: amount });
}

// ---------- Sheet ----------
function sheet_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('tab "' + name + '" belum ada, jalankan setup()');
  return sh;
}
function read_(name) {
  const sh = sheet_(name), head = SHEETS[name], n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, head.length).getValues().map((v, i) => {
    const o = { _row: i + 2 };
    head.forEach((h, j) => {
      let x = v[j];
      if (x instanceof Date) x = ymd_(x);
      o[h] = h === 'nominal' ? amount_(x) : String(x === null || x === undefined ? '' : x);
    });
    return o;
  });
}
// Nominal yang diketik di sheet: 25000, 25.000, atau Rp 25.000
function amount_(x) {
  const s = String(x === null || x === undefined ? '' : x).replace(/^\s*(-?)\s*(rp|idr)\.?\s*/i, '$1').trim();
  return Number(/^-?\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, '') : s) || 0;
}
// Teks dari email tidak boleh dibaca Sheets sebagai rumus
function safe_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }
function values_(name, o) { return SHEETS[name].map(h => safe_(o[h] === undefined || o[h] === null ? '' : o[h])); }
function write_(name, row, o) { sheet_(name).getRange(row, 1, 1, SHEETS[name].length).setValues([values_(name, o)]); }
// Banyak baris (mis. ganti nama akun) ditulis sekali jalan supaya tidak kena batas waktu
function writeMany_(name, rows, edited) {
  const list = Object.keys(edited);
  if (list.length <= 15) return list.forEach(n => write_(name, Number(n), edited[n]));
  sheet_(name).getRange(2, 1, rows.length, SHEETS[name].length).setValues(rows.map(r => values_(name, edited[r._row] || r)));
}
function append_(name, list) {
  if (!list.length) return;
  const sh = sheet_(name), start = sh.getLastRow() + 1, width = SHEETS[name].length;
  if (start + list.length - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), start + list.length - sh.getMaxRows());
  sh.getRange(start, 1, list.length, width).setNumberFormat('@').setValues(list.map(o => values_(name, o)));
}
// Baris yang diketik langsung di sheet belum punya id: beri id di sini
function transactions_() {
  return read_('transaksi').filter(r => r.tanggal && !r.dihapus).map(r => {
    if (!r.id) { r.id = Utilities.getUuid(); write_('transaksi', r._row, r); }
    delete r._row; delete r.dihapus;
    return r;
  });
}
function state_() {
  const parts = read_('pengaturan').filter(r => /^state\d+$/.test(r.kunci)).sort((a, b) => a.kunci.slice(5) - b.kunci.slice(5));
  return parts.length ? JSON.parse(parts.map(p => p.nilai).join('')) : null;
}
function saveState_(state) {
  const sh = sheet_('pengaturan'), text = JSON.stringify(state), rows = [];
  for (let i = 0; i * 40000 < text.length; i++) rows.push({ kunci: 'state' + i, nilai: text.slice(i * 40000, (i + 1) * 40000) });
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).clearContent();
  append_('pengaturan', rows);
}

// ---------- Draf ----------
// Draf yang diketik langsung di sheet perlu penanda supaya bisa disetujui atau dibuang
function drafts_() {
  return read_('draf').filter(r => r.status === 'baru' && r.tanggal).map(r => {
    if (!r.sumber) { r.sumber = 'sheet:' + Utilities.getUuid(); write_('draf', r._row, r); }
    delete r._row;
    return r;
  });
}
function close_(sources, status) {
  if (!sources.length) return;
  const set = {};
  sources.forEach(s => String(s).split(' ').forEach(x => set[x] = 1));
  read_('draf').filter(r => r.status === 'baru' && r.sumber.split(' ').some(x => set[x]))
    .forEach(r => write_('draf', r._row, Object.assign(r, { status })));
}
const minutes_ = t => /^\d\d:\d\d/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : -999;
// Transfer dari notifikasi (mis. GoPay ke BTN) dan email "transfer masuk" adalah uang yang sama
function crossed_(list, d) {
  const near = x => x.tanggal === d.tanggal && Number(x.nominal) === Number(d.nominal) && Math.abs(minutes_(x.jam) - minutes_(d.jam)) <= 30;
  const notif = x => /(^| )(notif|struk):/.test(x.sumber || ''), used = x => / \+ /.test(x.alasan || '');
  if (d.jenis === 'income') return list.find(x => x.jenis === 'transfer' && notif(x) && !used(x) && x.ke_akun === d.akun && near(x));
  if (d.jenis === 'transfer' && notif(d)) return list.find(x => x.jenis === 'income' && !used(x) && x.akun === d.ke_akun && near(x));
}
// Uang yang sama sering diberitahu dua bank (mis. kantor transfer lewat BNI ke BTN)
function twin_(list, d) {
  return list.find(x => x.jenis === 'income' && d.jenis === 'income' && x.akun === d.akun && x.tanggal === d.tanggal && Number(x.nominal) === d.nominal &&
    Math.abs(minutes_(x.jam) - minutes_(d.jam)) <= 10 && x.bank !== d.bank);
}
// Pembayaran yang sama bisa masuk dari notifikasi dan dari layar bukti bayar. Satu notifikasi hanya cocok dengan satu bukti.
function samePay_(list, d) {
  const has = (x, k) => new RegExp('(^| )' + k + ':').test(x.sumber || ''), kind = has(d, 'struk') ? 'struk' : has(d, 'notif') ? 'notif' : '';
  if (!kind) return;
  const other = kind === 'struk' ? 'notif' : 'struk', name = x => flat_(x.merchant || x.vendor), a = name(d);
  return list.find(x => {
    if (!has(x, other) || has(x, kind) || x.jenis !== d.jenis || x.tanggal !== d.tanggal || x.akun !== d.akun || Number(x.nominal) !== d.nominal) return false;
    if (d.jenis === 'transfer') return x.ke_akun === d.ke_akun;
    const b = name(x); return a && b && (a.indexOf(b) === 0 || b.indexOf(a) === 0);
  });
}
function addDrafts_(rows) {
  const drafts = read_('draf'), known = {};
  drafts.concat(read_('transaksi')).forEach(r => String(r.sumber).split(' ').forEach(s => s && (known[s] = 1)));
  drafts.forEach(x => x.bank = /bni/i.test(x.alasan) ? 'BNI' : 'BTN');
  const add = [];
  let count = 0;
  rows.forEach(d => {
    d = Object.assign({ id: Utilities.getUuid(), status: 'baru', dibuat: new Date().toISOString() }, d, { nominal: Number(d.nominal) });
    if (!d.tanggal || !d.nominal || (d.sumber && known[d.sumber])) return;
    const same = samePay_(drafts.concat(add), d);
    if (same) {
      same.sumber = (same.sumber + ' ' + d.sumber).trim();
      if (same._row) write_('draf', same._row, same);
      known[d.sumber] = 1;
      return;
    }
    const other = crossed_(drafts.concat(add), d);
    if (other) {
      const sources = (other.sumber + ' ' + d.sumber).trim();
      if (d.jenis === 'transfer') Object.assign(other, { jenis: 'transfer', akun: d.akun, ke_akun: d.ke_akun, kategori: '', vendor: d.vendor, merchant: '' });
      Object.assign(other, { sumber: sources, alasan: 'Notifikasi + email: ' + (d.ke_akun || other.ke_akun) + ' (satu transfer)' });
      if (other._row) write_('draf', other._row, other);
      if (d.sumber) known[d.sumber] = 1;
      return;
    }
    const pair = twin_(drafts.concat(add), d);
    if (pair) {
      pair.sumber = (pair.sumber + ' ' + d.sumber).trim();
      if (d.bank === 'BNI') Object.assign(pair, { vendor: d.vendor, kategori: d.kategori, catatan: d.catatan, merchant: d.merchant });
      pair.bank = 'BNI';
      if (!/BNI/.test(pair.alasan)) pair.alasan = (pair.alasan + ' BNI + BTN').trim();
      if (pair._row) write_('draf', pair._row, pair);
    } else { add.push(d); count++; }
    if (d.sumber) known[d.sumber] = 1;
  });
  append_('draf', add);
  return count;
}

// ---------- Notifikasi (teks dari screenshot) ----------
const SECRET = /\botp\b|kode (verifikasi|rahasia)|verification code|jangan (beri|bagi)|do not share/i;
const PROMO = /promo|diskon|voucher|cashback hingga|s\.d\.|hingga rp|up to|dapatkan|yuk\b/i;
const AMT = '(?:Rp|IDR)\\s?([\\d.,]*\\d)';
// Urutan penting: pola yang lebih khusus lebih dulu. who = penerima / pengirim
const NOTIF = [
  { jenis: 'income', re: AMT + '\\s+(?:received from|diterima dari|masuk dari)\\s+(.+)' },
  { jenis: 'income', re: '(?:received|menerima|terima|dapat kiriman)\\b.{0,30}?' + AMT + '\\s+(?:from|dari)\\s+(.+)' },
  { jenis: 'out', re: AMT + '\\s+(?:has been )?(?:sent to|transferred to|berhasil dikirim ke|dikirim ke|ditransfer ke)\\s+(.+)' },
  { jenis: 'out', re: '(?:transfer|kirim uang)\\b.{0,30}?' + AMT + '\\s+(?:ke|to)\\s+(.+)' },
  { jenis: 'expense', re: AMT + '\\s+(?:paid to|dibayar ke|dibayarkan ke)\\s+(.+)' },
  { jenis: 'expense', re: '(?:paid|pembayaran|bayar)\\b.{0,30}?' + AMT + '\\s+(?:to|at|ke|di|kepada)\\s+(.+)' }
];
const APPS = [[/gopay/i, 'gopay'], [/sea\s?bank/i, 'seabank'], [/shopee\s?pay/i, 'shopeepay'], [/\bovo\b/i, 'ovo'], [/\bdana\b/i, 'dana'], [/jago\b/i, 'jago'], [/livin|mandiri/i, 'mandiri']];
const flat_ = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// Teks layar menjadi daftar transaksi. Hanya kalimat notifikasi yang dikenali, bagian layar lain diabaikan.
function parseNotif_(text, accounts) {
  const lines = text.split(/\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const own = name => accounts.find(a => flat_(a) === flat_(name)) || '';
  const found = [];
  let app = '';
  for (let i = 0; i < lines.length; i++) {
    // nama bank di dalam kalimat transaksi adalah tujuannya, bukan aplikasi pengirim notifikasi
    const hit = !new RegExp(AMT, 'i').test(lines[i]) && APPS.find(a => a[0].test(lines[i]) && lines[i].length < 40);
    if (hit) app = hit[1];
    // kalimat notifikasi bisa terpotong jadi dua baris
    const pair = lines[i] + ' ' + (lines[i + 1] || '');
    let used = 0, match = null, rule = null;
    // baris berisi nominal saja adalah angka besar di layar bukti bayar, bukan kalimat notifikasi
    for (const source of new RegExp('^-?' + AMT + '$', 'i').test(lines[i]) ? [] : [lines[i], pair]) {
      for (const r of NOTIF) { const m = source.match(new RegExp(r.re, 'i')); if (m) { match = m; rule = r; break; } }
      if (match) { used = source === pair ? 1 : 0; break; }
    }
    if (!match || match.index >= lines[i].length || PROMO.test(lines[i])) continue;
    if (used && new RegExp(AMT, 'i').test(lines[i + 1]) && !new RegExp(AMT, 'i').test(lines[i])) continue; // milik baris berikutnya
    const nominal = money_(match[1]);
    const who = match[2].replace(/\s+(berhasil|sukses|successful(ly)?)\b.*$/i, '').split(/\.(\s|$)/)[0].replace(/\d{6,}/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (nominal && who) found.push({ rule: rule.jenis, nominal, who, app });
    i += used;
  }
  return found.map(f => {
    const account = own(f.app) || (f.app === 'gopay' || !f.app ? own('gopay') : '') || f.app || 'GoPay';
    const row = { akun: account, ke_akun: '', kategori: '', catatan: '', merchant: f.who, vendor: f.who, nominal: f.nominal, jenis: f.rule === 'out' ? 'expense' : f.rule, alasan: f.app ? '' : 'Cek akun sumbernya' };
    if (f.rule === 'income') Object.assign(row, { kategori: 'Incoming Transfer' });
    const target = f.rule === 'out' && accounts.find(a => a !== account && flat_(f.who).indexOf(flat_(a)) === 0);
    if (target) Object.assign(row, { jenis: 'transfer', ke_akun: target, merchant: '', vendor: 'self', alasan: 'Cek: rekening sendiri? Kalau bukan, ubah jadi Pengeluaran' });
    return row;
  });
}

// Layar GoPay: bukti sesaat setelah bayar ("Berhasil bayar ke ...") dan rincian dari riwayat (nominal, lalu nama merchant,
// "Ditransfer ke ...", atau "Tarik tunai di ..."). Isi tabelnya boleh terbaca per baris atau per kolom.
function parseGopay_(text, accounts) {
  const lines = text.split(/\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean), all = lines.join('\n');
  const paid = lines.findIndex(l => /berhasil bayar ke\b/i.test(l));
  const detail = /(rincian transaksi|detail pembayaran)/i.test(all) && /metode pembayaran/i.test(all) && /\b(selesai|sukses|berhasil)\b/i.test(all);
  if ((paid < 0 && !detail) || /\b(gagal|dibatalkan|diproses|pending|dikembalikan)\b/i.test(all)) return null;
  const clean = t => t.replace(/\d{6,}/g, '').replace(/^[^A-Za-z\d]+/, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  // nominal besar berdiri sendiri di barisnya; "Rp" bisa terbaca terpisah dari angkanya
  let top = lines.findIndex(l => new RegExp('^\\W{0,3}' + AMT + '\\W{0,3}$', 'i').test(l)), head = top;
  let nominal = top < 0 ? 0 : money_(lines[top].match(new RegExp(AMT, 'i'))[1]);
  if (!nominal && (top = lines.findIndex((l, i) => /^(rp|idr)$/i.test(l) && /^\d[\d.,]*$/.test(lines[i + 1] || ''))) >= 0) { nominal = money_(lines[top + 1]); head = top + 1; }
  if (!nominal) return null;
  const row = { akun: accounts.find(a => flat_(a) === 'gopay') || 'GoPay', ke_akun: '', kategori: '', catatan: '', merchant: '', vendor: '', nominal, jenis: 'expense', alasan: '' };
  const own = key => accounts.find(a => flat_(a) === key && a !== row.akun) || '';
  const end = lines.findIndex(l => /^\W*(rincian transaksi|detail pembayaran)/i.test(l)), stop = end > head ? end : lines.length;
  const title = paid >= 0 ? '' : lines[head + 1] || '';
  let m;
  if (paid >= 0) {
    let who = lines[paid].replace(/^.*?berhasil bayar ke\s*/i, ''), next = paid + 1;
    if (!who) who = lines[next++] || '';
    const tail = /\s[-\u2013\u2014]\s*[^-\u2013\u2014]+$/; // " - DANA" di belakang nama adalah penyedia QRIS
    if (!tail.test(who) && tail.test(lines[next] || '')) who += ' ' + lines[next];
    row.vendor = clean(who.replace(tail, ''));
  } else if ((m = title.match(/^\W*(?:ditransfer|transfer|dikirim|kirim uang) ke\s+(.+)/i))) {
    const bank = lines[head + 2] || '', known = /[\d*]{3,}/.test(bank) && BANK_NAMES.find(b => b[0].test(bank)), mine = known && own(known[1]);
    row.vendor = clean(m[1]);
    row.catatan = lines.slice(head + (/[\d*]{3,}/.test(bank) ? 3 : 2), stop).map(l => l.replace(/^(?:[^A-Za-z]|\d)+/, '').trim()).filter(l => /[A-Za-z]{3}/.test(l)).join(' ').slice(0, 60);
    if (mine) Object.assign(row, { jenis: 'transfer', ke_akun: mine, alasan: 'Cek: rekening sendiri? Kalau bukan, ubah jadi Pengeluaran' });
  } else if (/tarik tunai/i.test(title)) {
    const cash = own('cash') || own('tunai');
    if (cash) Object.assign(row, { jenis: 'transfer', ke_akun: cash }); else row.alasan = 'Tarik tunai, ubah jadi Transfer';
    row.vendor = clean(title);
  } else if ((m = title.match(/^\W*(?:diterima|ditransfer|transfer|uang masuk) dari\s+(.+)/i))) {
    Object.assign(row, { jenis: 'income', kategori: 'Incoming Transfer', vendor: clean(m[1]) });
  } else {
    row.vendor = clean(title);
    if (/top ?up|isi saldo|cashback|refund|pengembalian/i.test(title)) Object.assign(row, { jenis: 'income', alasan: 'Cek jenisnya: top up atau uang masuk?' });
    else if (!/merchant|acquirer/i.test(all)) row.alasan = 'Cek jenisnya: layar ini belum dikenal';
  }
  if (!/[A-Za-z]{2}/.test(row.vendor)) return null;
  row.merchant = row.vendor;
  if (row.jenis === 'transfer') Object.assign(row, { merchant: '', vendor: 'self' });
  if (/pay ?later/i.test(all)) row.alasan = 'Dibayar dengan GoPayLater, cek akunnya';
  if (/biaya (admin|transfer|layanan)/i.test(all) && !/gratis/i.test(all)) row.alasan = row.alasan || 'Mungkin ada biaya admin, cek nominalnya';
  const rest = lines.slice(head + 1).join('\n'); // jam di pojok atas layar tidak ikut dibaca
  const day = all.match(/\b(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(20\d\d)\b/), month = day && MONTHS[day[2].toLowerCase()];
  const tanggal = month ? day[3] + '-' + pad_(month) + '-' + pad_(day[1]) : '';
  const time = rest.match(/\b(\d{1,2})[:.](\d\d)\s*([AP])\.?M\b/i) || rest.match(/\b([01]\d|2[0-3]):(\d\d)\b/);
  const hour = time && (time[3] ? Number(time[1]) % 12 + (/p/i.test(time[3]) ? 12 : 0) : Number(time[1]));
  if (!month) row.alasan = 'Cek tanggalnya';
  // Awal ID transaksi memuat tanggal dan jam UTC sampai detik, jadi sebelum pukul 07.00 tanggalnya masih kemarin
  const before = month ? new Date(Date.UTC(Number(day[3]), month - 1, Number(day[1]) - 1)).toISOString().slice(0, 10) : '';
  const id = (all.match(/\b\d{16}/g) || []).find(x => month && [tanggal, before].some(t => x.indexOf(t.replace(/-/g, '')) === 2)) || '';
  return { row, tanggal, jam: time ? pad_(hour) + ':' + time[2] : '', id };
}

// Layar "Rincian Transaksi" Sea Bank. Tiap pihak ditulis sebagai nama, lalu "BANK: nomor rekening". Nomor rekening tidak disimpan.
const BANK_NAMES = [[/sea\s?bank/i, 'seabank'], [/\bbtn\b|tabungan negara/i, 'btn'], [/\bbni\b|negara indonesia/i, 'bni'], [/\bjago\b/i, 'jago'], [/gopay/i, 'gopay'], [/shopee\s?pay/i, 'shopeepay'], [/mandiri/i, 'mandiri']];
function parseSeaBank_(text, accounts) {
  const lines = text.split(/\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean), all = lines.join('\n');
  if (!/rincian transaksi/i.test(all) || !/transaksi (selesai|berhasil|sukses)/i.test(all) || /\b(gagal|dibatalkan|diproses|pending)\b/i.test(all)) return null;
  const label = /^(dari|ke)\b[\s:]*/i, sides = [];
  lines.forEach((l, i) => {
    const m = l.match(/([A-Za-z][A-Za-z .&()-]*?)\s*:\s*[\d*xX\s-]{6,}\d/);
    if (!m) return;
    let name = '';
    // nama ada di atas baris rekening; ikon bisa terbaca sebagai satu huruf lepas
    for (let k = i - 1; k >= 0 && k >= i - 3 && !name; k--) name = lines[k].replace(label, '').replace(/^(?:[^A-Z\s]\s+)+/, '').replace(/[^A-Za-z.)]+$/, '').trim();
    const bank = BANK_NAMES.find(b => b[0].test(m[1]));
    sides.push({ name: name.slice(0, 60), bank: bank ? bank[1] : '' });
  });
  const sum = all.match(new RegExp(AMT.replace('\\s?', '\\s*'), 'i')), nominal = sum && money_(sum[1]);
  if (sides.length !== 2 || !nominal || !sides.some(s => s.bank === 'seabank')) return null;
  const [from, to] = sides, own = key => accounts.find(a => flat_(a) === key) || '', sea = own('seabank') || 'Sea Bank';
  const incoming = from.bank !== 'seabank', other = incoming ? from : to;
  if (!other.name) return null;
  const row = { akun: sea, ke_akun: '', kategori: incoming ? 'Incoming Transfer' : '', catatan: '', merchant: other.name, vendor: other.name, nominal, jenis: incoming ? 'income' : 'expense', alasan: '' };
  if (flat_(from.name) === flat_(to.name)) { // nama sama: rekening sendiri
    const mine = own(other.bank);
    if (mine && mine !== sea) Object.assign(row, { jenis: 'transfer', akun: incoming ? mine : sea, ke_akun: incoming ? sea : mine, kategori: '', merchant: '', vendor: 'self', alasan: incoming ? 'Cek: mungkin sudah masuk dari email bank' : '' });
    else row.alasan = 'Rekening sendiri? Ubah jadi Transfer dan pilih akunnya';
  }
  const fee = all.match(/biaya[^\n]*?(?:Rp|IDR)\s?([\d.,]*\d)/i);
  if (fee && money_(fee[1])) row.alasan = 'Ada biaya transfer, cek nominalnya';
  const at = when_((all.match(/\d{1,2}\s+[A-Za-z]{3}[a-z]*\s+20\d\d,?\s+\d\d:\d\d/) || [''])[0]);
  if (!at) row.alasan = 'Cek tanggalnya';
  return { row, tanggal: at ? at.tanggal : '', jam: at ? at.jam : '', id: ((all.match(/\b20\d{18,}/) || [''])[0]).slice(0, 25) };
}

function fromText_(text, now) {
  // Baris berisi kode rahasia tidak diproses (Shortcut juga berhenti sebelum mengirim bila ada kata OTP)
  const safe = text.split(/\n/).map(l => SECRET.test(l) ? '-' : l).join('\n');
  const state = state_(), accounts = state && state.accounts ? state.accounts.map(a => a.name) : [];
  const history = read_('transaksi').filter(r => r.merchant && !r.dihapus), rules = read_('aturan');
  const tanggal = ymd_(now), jam = Utilities.formatDate(now, 'Asia/Jakarta', 'HH:mm'), seen = {};
  const bukti = parseSeaBank_(safe, accounts) || parseGopay_(safe, accounts);
  if (bukti) {
    const d = Object.assign(bukti.row, { tanggal: bukti.tanggal || tanggal, jam: bukti.jam || (bukti.tanggal ? '' : jam) });
    d.sumber = 'struk:' + (bukti.id || [d.tanggal, d.jam, d.nominal, flat_(d.vendor).slice(0, 30)].join(':'));
    classify_(d, history, rules);
    // Sudah dicatat manual? Draf tetap dibuat (bisa saja dua pembayaran), tapi diberi peringatan
    if (read_('transaksi').some(r => !r.dihapus && r.tanggal === d.tanggal && r.akun === d.akun && r.jenis === d.jenis && Number(r.nominal) === d.nominal)) d.alasan = 'Mungkin sudah dicatat: nominal, akun, dan tanggalnya sama';
    return { found: 1, added: addDrafts_([Object.assign(d, { bank: 'NOTIF' })]) };
  }
  const rows = parseNotif_(safe, accounts).map(d => {
    // Kunci anti-ganda: screenshot yang sama di hari yang sama tidak membuat draf baru
    const key = ['notif', tanggal, flat_(d.akun), d.nominal, flat_(d.vendor === 'self' ? d.ke_akun : d.vendor).slice(0, 30)].join(':');
    seen[key] = (seen[key] || 0) + 1;
    return Object.assign(classify_(Object.assign(d, { tanggal, jam }), history, rules), { sumber: key + ':' + seen[key], bank: 'NOTIF' });
  });
  return { found: rows.length, added: addDrafts_(rows) };
}

// ---------- Email ----------
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
// Menambah bank baru: tambah alamat pengirim di sini dan satu fungsi parser.
const BANKS = [
  { bank: 'BTN', from: 'balebybtn@btn.co.id', parse: parseBtn_ },
  { bank: 'BNI', from: 'bnidirect@bni.co.id', parse: parseBni_ }
];

// Isi email (HTML atau teks bertabel) menjadi daftar sel, supaya label dan nilainya mudah dicari
function cells_(body) {
  return String(body).replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(td|th|tr|p|div|h\d|li)>|<br\s*\/?>/gi, '|').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .split(/[|\n]/).map(s => s.replace(/\*/g, x => x).replace(/\s+/g, ' ').trim()).filter(s => s && s !== ':' && !/^-{3,}$/.test(s));
}
function field_(cells, label) {
  const i = cells.findIndex(c => c.replace(/\s*:$/, '').toLowerCase() === label.toLowerCase());
  return i < 0 || i + 1 >= cells.length ? '' : cells[i + 1].replace(/^:\s*/, '');
}
// "Rp 20.000,00" (BTN) dan "IDR 310,600.00" (BNI)
function money_(s) {
  const n = String(s).replace(/[^\d.,]/g, '').replace(/[.,]\d{2}$/, '').replace(/[.,]/g, '');
  return Number(n) || 0;
}
function when_(s) {
  let m = String(s).match(/(\d{1,2})[\/-](\d{1,2})[\/-](20\d\d)\D+(\d\d:\d\d)/);
  if (m) return { tanggal: m[3] + '-' + pad_(m[2]) + '-' + pad_(m[1]), jam: m[4] };
  m = String(s).match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(20\d\d)\D+(\d\d:\d\d)/);
  if (m && MONTHS[m[2].toLowerCase()]) return { tanggal: m[3] + '-' + pad_(MONTHS[m[2].toLowerCase()]) + '-' + pad_(m[1]), jam: m[4] };
  return null;
}
const pad_ = n => ('0' + n).slice(-2);
const ymd_ = d => Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy-MM-dd');

function parseBtn_(subject, cells) {
  const f = l => field_(cells, l), text = cells.join(' '), at = when_(f('Tanggal/Waktu'));
  if (!at) return []; // bukan notifikasi transaksi (mis. OTP)
  const base = Object.assign({ akun: 'BTN', ke_akun: '', catatan: '' }, at);
  const fee = money_(f('Biaya Admin') || f('Biaya Transfer'));
  const withFee = (row, amount) => [Object.assign(row, { nominal: amount })].concat(fee ? [Object.assign({}, base, { jenis: 'expense', kategori: 'Admin Fees', vendor: row.ke_akun || row.vendor, merchant: '', nominal: fee, suffix: '#admin' })] : []);
  if (f('Pembayaran Ke')) {
    const merchant = f('Pembayaran Ke').replace(/\s+-\s+[^-]+$/, '').trim();
    return [Object.assign(base, { jenis: 'expense', merchant, vendor: merchant, nominal: money_(f('Total') || f('Nominal')) })];
  }
  if (/transfer masuk/i.test(text)) {
    const remark = f('Remark Transaksi');
    return [Object.assign(base, { jenis: 'income', kategori: 'Incoming Transfer', merchant: '', vendor: 'Transfer masuk', catatan: remark === '-' ? '' : remark, nominal: money_(f('Nominal')) })];
  }
  if (f('Nama Penerima')) {
    const to = f('Nama Penerima'), self = to.toLowerCase() === f('Nama Pengirim').toLowerCase();
    return withFee(Object.assign(base, { jenis: 'expense', merchant: to, vendor: to, kategori: 'Others', alasan: self ? 'Transfer ke rekening sendiri, ubah jadi Transfer' : 'Cek kategorinya' }), money_(f('Nominal Transfer')));
  }
  if (f('Jenis Transaksi')) { // pembelian atau pembayaran tagihan
    if (f('Status') && !/sukses|berhasil/i.test(f('Status'))) return [];
    const kind = f('Jenis Transaksi'), amount = money_(f('Nominal Pembayaran') || f('Nominal'));
    if (/gopay/i.test(kind)) return withFee(Object.assign(base, { jenis: 'transfer', ke_akun: 'GoPay', merchant: '', vendor: 'self' }), amount);
    const wallet = /dana|ovo|shopee|linkaja/i.test(kind);
    return withFee(Object.assign(base, { jenis: 'expense', merchant: kind, vendor: kind, kategori: wallet ? 'E-Wallet Top Up' : '', alasan: wallet ? 'Cek: top up atau bayar orang?' : '' }), amount);
  }
  // Jenis email baru: tetap jadi draf supaya tidak hilang
  const amount = money_(f('Total') || f('Nominal'));
  return amount ? [Object.assign(base, { jenis: 'expense', merchant: '', vendor: subject, kategori: 'Others', nominal: amount, alasan: 'Jenis email baru, cek semuanya' })] : [];
}

function parseBni_(subject, cells) {
  const f = l => field_(cells, l), at = when_(f('Tanggal/Jam'));
  if (!at || !/berhasil/i.test(f('Status'))) return [];
  const clean = s => s.replace(/^[*\d\s\-]+/, '').trim();
  const sender = clean(f('Pengirim')), receiver = clean(f('Penerima')), bank = f('Bank Penerima'), note = f('Keterangan Pembayaran');
  const account = /tabungan negara|btn/i.test(bank) ? 'BTN' : 'BNI';
  const category = /gaji|salary/i.test(note) ? 'Salary' : /bonus|thr\b/i.test(note) ? 'Bonus' : 'Incoming Transfer';
  return [Object.assign({ jenis: 'income', akun: account, ke_akun: '', kategori: category, merchant: sender, vendor: sender, catatan: note, nominal: money_(f('Nominal')), alasan: receiver ? '' : 'Cek arah transaksinya' }, at)];
}

// Isi vendor dan kategori: riwayat merchant yang sama dulu, lalu tab "aturan"
function classify_(d, history, rules) {
  if (d.jenis === 'transfer' || d.kategori === 'Admin Fees') return d;
  const name = (d.merchant || '').toLowerCase();
  const past = name && history.filter(h => h.merchant.toLowerCase() === name && h.jenis === d.jenis).pop();
  if (past) return Object.assign(d, { vendor: past.vendor, kategori: past.kategori });
  for (const r of rules.slice().reverse()) { // aturan yang ditambahkan belakangan menang
    let hit = false;
    try { hit = r.kata_kunci && new RegExp(r.kata_kunci, 'i').test((d.merchant || '') + ' ' + (d.vendor || '')); } catch (e) {}
    if (!hit) continue;
    const hour = Number(String(d.jam).slice(0, 2));
    const vendor = r.vendor === '@waktu' ? (hour < 11 ? 'Breakfast' : hour < 16 ? 'Lunch' : 'Dinner') : r.vendor;
    return Object.assign(d, { vendor: vendor || d.vendor, kategori: r.kategori || d.kategori });
  }
  if (!d.kategori) Object.assign(d, { kategori: 'Others', alasan: d.alasan || 'Kategori belum dikenal' });
  return d;
}

// Dijalankan pemicu tiap jam. Hanya membaca email dari bank di daftar BANKS; isi email tidak disimpan.
function scanEmail() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return scan_(); } finally { lock.releaseLock(); }
}
function scan_() {
  const since = PropertiesService.getScriptProperties().getProperty('MULAI') || ymd_(new Date());
  const history = read_('transaksi').filter(r => r.merchant && !r.dihapus), rules = read_('aturan');
  const found = [];
  GmailApp.search('from:(' + BANKS.map(b => b.from).join(' OR ') + ') newer_than:14d', 0, 100).forEach(thread => {
    thread.getMessages().forEach(msg => {
      const from = (msg.getFrom().match(/<([^>]+)>/) || [0, msg.getFrom()])[1].trim().toLowerCase();
      const bank = BANKS.find(b => b.from === from);
      if (!bank || ymd_(msg.getDate()) < since) return;
      bank.parse(msg.getSubject(), cells_(msg.getBody())).forEach(d => {
        const suffix = d.suffix || ''; delete d.suffix;
        found.push(Object.assign(classify_(d, history, rules), { sumber: 'gmail:' + msg.getId() + suffix, bank: bank.bank, alasan: d.alasan || (bank.bank === 'BNI' ? 'BNI' : '') }));
      });
    });
  });
  found.sort((a, b) => (a.tanggal + a.jam).localeCompare(b.tanggal + b.jam));
  return addDrafts_(found);
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
