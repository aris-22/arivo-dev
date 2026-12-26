# Operasional Arivo

**Versi 1.6.0** · 26 Des 2026

## Komponen
| Komponen | Letak |
|---|---|
| Aplikasi | GitHub Pages, repo `aris-22/arivo`, branch `main` |
| Data | Google Sheet **Arivo** di folder Drive **Arivo** |
| API, pembaca email, laporan | Apps Script yang menempel pada sheet: `Kode.gs` (dari `apps-script/Code.gs`), `Laporan.gs`, dan `Cadangan.gs` |

## Pemicu Apps Script
| Fungsi | Jadwal | Memasang |
|---|---|---|
| scanEmail | tiap jam | jalankan `setup` |
| laporanBulanan | tanggal 1, sekitar pukul 07.00 WIB | jalankan `aktifkanLaporan` |
| cadanganMingguan | Minggu, sekitar pukul 22.00 WIB | jalankan `aktifkanCadangan` |

Laporan email mengikuti tanggal gajian di Settings aplikasi setelah tersinkron. `GAJIAN` pada `Laporan.gs` hanya dipakai bila tanggal itu belum pernah diubah.

## Memperbarui
- **Aplikasi:** naikkan `VERSI` di `sw.js`, nomor versi di Settings, dan `CHANGELOG.md`, lalu push ke `main`.
- **Apps Script:** tempel kode baru, lalu Deploy > Manage deployments > edit > New version. Alamat tetap.

## Mengganti kunci sinkron
Lakukan bila kunci pernah terlihat orang lain.
1. Apps Script > Project Settings > Script Properties: hapus `KUNCI`.
2. Jalankan `setup`, salin kunci baru dari log.
3. Isi kunci baru di tiap perangkat dan di Shortcut iPhone.

## Cadangan dan pemulihan
- Cadangan: **Settings > Impor & ekspor > Unduh cadangan lengkap (.json)**. Simpan di tempat pribadi, jangan di repo.
- Otomatis: folder Drive **Arivo/Cadangan**, sekitar 1 MB per berkas, 8 terakhir. Logo tidak ikut; logo tersimpan di tab `pengaturan`.
- Pulihkan: menu yang sama, **Pilih berkas**. Pemulihan mengganti seluruh data di perangkat. Bila sinkron masih tersambung, transaksi yang dibuat setelah cadangan itu bisa ikut ditandai terhapus di Sheet, jadi tekan **Putuskan sambungan** dulu.
- Transaksi yang dihapus hanya ditandai di kolom `dihapus` pada tab `transaksi`. Kosongkan kolom itu untuk memulihkan.

## Pemeriksaan bila bermasalah
| Gejala | Periksa |
|---|---|
| Sinkron gagal | Alamat berakhiran `/exec`, kunci sama persis, akses web app **Anyone** |
| Draf email tidak muncul | Apps Script > Executions; email bertanggal setelah `MULAI` |
| Laporan bulanan tidak datang | Apps Script > Triggers dan Executions; izin Drive sudah disetujui |
| Shortcut: "Kunci Arivo salah" | Salin kunci lagi dari panduan di aplikasi |
| Versi lama masih tampil | Ketuk **Perbarui**, atau tutup lalu buka aplikasi |
