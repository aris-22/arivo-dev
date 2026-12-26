/**
 * Cadangan mingguan Arivo: berkas JSON di folder "Cadangan" di samping Google Sheets ini,
 * formatnya sama dengan cadangan dari aplikasi. Butuh subFolder_ dari Laporan.gs.
 * Jalankan aktifkanCadangan() sekali. Kunci API tidak ikut tersimpan. Logo tetap di tab pengaturan.
 */
const SIMPAN = 8; // jumlah berkas cadangan yang dipertahankan

function aktifkanCadangan() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'cadanganMingguan').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('cadanganMingguan').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(22).inTimezone('Asia/Jakarta').create();
  cadanganMingguan(); // cadangan pertama langsung dibuat
}

function cadanganMingguan() {
  const data = susunCadangan_(read_('transaksi').filter(t => t.tanggal && !t.dihapus), state_() || {});
  const name = 'arivo-cadangan-' + ymd_(new Date()) + '.json', folder = subFolder_('Cadangan'), sama = folder.getFilesByName(name);
  while (sama.hasNext()) sama.next().setTrashed(true);
  folder.createFile(name, JSON.stringify(data), 'application/json');
  const files = [], all = folder.getFiles();
  while (all.hasNext()) { const f = all.next(); if (/^arivo-cadangan-\d{4}-\d{2}-\d{2}\.json$/.test(f.getName())) files.push(f); }
  files.sort((a, b) => b.getName().localeCompare(a.getName())).slice(SIMPAN).forEach(f => f.setTrashed(true));
}

// Baris sheet (memakai nama) menjadi data aplikasi (memakai id). Murni, bisa diuji di Node.
function susunCadangan_(rows, state) {
  const data = { accounts: (state.accounts || []).slice(), categories: (state.categories || []).slice(), bills: state.bills || [], budgets: state.budgets || [], goals: state.goals || [], removed: state.removed || [] };
  if (state.assets) data.assets = state.assets;
  const low = s => String(s).toLowerCase();
  const akun = name => {
    if (!name) return null;
    let a = data.accounts.find(x => low(x.name) === low(name));
    if (!a) data.accounts.push(a = { id: 'akun-' + data.accounts.length, name, opening: 0, sort: data.accounts.length });
    return a.id;
  };
  const kategori = (name, type) => {
    if (type !== 'expense' && type !== 'income') return null;
    const want = name || (type === 'expense' ? 'Others' : 'Additional Income');
    let c = data.categories.find(x => x.kind === type && low(x.name) === low(want));
    if (!c) data.categories.push(c = { id: 'kategori-' + data.categories.length, name: want, kind: type, grp: type === 'income' ? want : 'Others', sort: 999 });
    return c.id;
  };
  data.transactions = rows.map(r => {
    const t = { id: r.id, date: r.tanggal, type: r.jenis, account_id: akun(r.akun), to_account_id: r.jenis === 'transfer' ? akun(r.ke_akun) : null,
      category_id: kategori(r.kategori, r.jenis), vendor: r.vendor || '', note: r.catatan || '', amount: Number(r.nominal) };
    if (r.tag) t.tags = String(r.tag).split(',').filter(Boolean);
    if (r.tagihan_id) Object.assign(t, { bill_id: r.tagihan_id, bill_month: r.bulan_tagihan });
    if (r.target_id) t.goal_id = r.target_id;
    if (r.sumber) t.source = r.sumber;
    if (r.merchant) t.merchant = r.merchant;
    return t;
  });
  return data;
}
