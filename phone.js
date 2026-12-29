// Panduan Shortcut iPhone, pemberitahuan versi baru, dan mode tanpa internet.
window.Phone = function (ctx) {
  const { $, el } = ctx;
  const button = (cls, text, run) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = run; return b; };
  async function copy(b, text) {
    const label = b.textContent;
    try { await navigator.clipboard.writeText(text); b.textContent = 'Tersalin ✓'; }
    catch (e) { // Safari lama: pilih teksnya supaya bisa disalin manual
      const i = document.createElement('textarea'); i.value = text; b.after(i); i.select(); b.textContent = document.execCommand('copy') ? 'Tersalin ✓' : 'Salin teks di bawah'; if (b.textContent.endsWith('✓')) i.remove();
    }
    setTimeout(() => { b.textContent = label; }, 2000);
  }
  function steps() {
    const cfg = ctx.config();
    if (!cfg) return $('phoneSteps').replaceChildren(el('p', 'mute', 'Sambungkan Google Sheets dulu lewat tombol "Sinkron Google Sheets & email bank".'));
    const step = (n, title, note, ...more) => { const c = el('div', 'card step'), body = el('div'); body.append(el('b', '', title), el('div', 'mute', note), ...more); c.append(el('span', 'no', String(n)), body); return c; };
    const msg = el('div', 'mute');
    $('phoneSteps').replaceChildren(
      step(1, 'Buat shortcut kosong', 'Buka aplikasi Shortcuts (Pintasan) di iPhone, tekan + di kanan atas. Tiap langkah berikut: ketuk kolom cari di bawah, ketik nama aksinya, lalu pilih.'),
      step(2, 'Take Screenshot', 'Cari "screenshot", pilih Take Screenshot. Tidak ada yang perlu diatur.'),
      step(3, 'Extract Text from Image', 'Cari "extract text". Gambarnya terisi sendiri dari langkah sebelumnya.'),
      step(4, 'Text', 'Cari "text", pilih aksi Text. Tempel kunci ini di kotaknya, lalu di baris bawahnya pilih variabel "Text from Image" yang muncul di atas keyboard.', button('mini', 'Salin kunci', ev => copy(ev.target, 'arivo:' + cfg.key + '\n'))),
      step(5, 'Get Contents of URL', 'Cari "contents of url". Tempel alamat ini di kolom URL. Ketuk tanda panahnya: Method = POST, Request Body = File, File = Text (hasil langkah 4).', button('mini', 'Salin alamat', ev => copy(ev.target, cfg.url))),
      step(6, 'Show Notification', 'Cari "show notification". Hapus tulisan contohnya, ganti dengan variabel "Contents of URL". Beri nama shortcut "Catat Arivo", lalu simpan.'),
      step(7, 'Pasang ke ketuk punggung', 'Settings → Accessibility → Touch → Back Tap → Double Tap → Catat Arivo.'),
      step(8, 'Coba', 'Buka bukti bayar GoPay atau rincian transaksi dari riwayat GoPay, "Rincian Transaksi" Sea Bank, atau tarik turun daftar notifikasi sampai notifikasi GoPay terlihat, lalu ketuk punggung iPhone dua kali. Kalau diminta izin, pilih Always Allow. Drafnya muncul di tombol + setelah Arivo dibuka.'),
      button('', 'Tes sambungan dari sini', async ev => {
        ev.target.disabled = true; msg.textContent = 'Mengecek…';
        try { const t = await (await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'arivo:' + cfg.key })).text(); msg.textContent = /tersambung/.test(t) ? '✅ Alamat dan kunci benar.' : /format/.test(t) ? 'Apps Script perlu versi baru.' : t.slice(0, 120); }
        catch (e) { msg.textContent = 'Tidak tersambung: ' + e.message; }
        ev.target.disabled = false;
      }), msg, el('p', 'mute', 'Kunci ini membuka data keuangan Anda. Jangan bagikan shortcutnya. Teks layar hanya dikirim ke Google Sheets milik Anda, dan baris berisi OTP diabaikan.'));
  }
  const open = on => { $('phoneSheet').classList.toggle('hide', !on); if (on) steps(); };
  $('phoneBtn').onclick = () => open(true);
  $('phoneClose').onclick = () => open(false);
  $('phoneSheet').onclick = ev => { if (ev.target === $('phoneSheet')) open(false); };
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') open(false); });

  // ---------- versi baru dan tanpa internet
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller; let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloading) { reloading = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      const offer = () => { if (reg.waiting && navigator.serviceWorker.controller) { $('updateBar').classList.remove('hide'); $('updateGo').onclick = () => { $('updateGo').disabled = true; reg.waiting.postMessage('pakai'); }; } };
      offer();
      reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') offer(); }); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {}); // misalnya dibuka dari berkas atau pratinjau
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }
  const net = () => $('offline').classList.toggle('hide', navigator.onLine);
  addEventListener('offline', net); addEventListener('online', () => { net(); ctx.online(); }); net();
  return { steps };
};
