# Panduan Pengguna Arivo

**Versi 1.6.0** · 26 Des 2026 · https://aris-22.github.io/arivo/

## Jadwal pemakaian

### Berjalan otomatis
| Kapan | Apa | Di mana |
|---|---|---|
| Tiap jam | Email BTN dan BNI dibaca, menjadi draf | Apps Script (`scanEmail`) |
| Saat aplikasi dibuka, kembali ke aplikasi, dan setelah ada perubahan | Sinkron dengan Google Sheets | Aplikasi |
| Tanggal 1 pukul 07.00 | Laporan PDF periode gajian terakhir dikirim ke email dan disimpan di folder Drive **Arivo/Laporan** | Apps Script (`laporanBulanan`) |
| Minggu pukul 22.00 | Cadangan `.json` di folder Drive **Arivo/Cadangan**, 8 berkas terakhir disimpan | Apps Script (`cadanganMingguan`) |
| Tiap 21.45 | Pemeriksaan harian: transaksi hari ini, draf, tagihan, email bank | Tugas terjadwal Claude |

### Yang Anda lakukan
| Kapan | Apa |
|---|---|
| Saat bayar KRL, LRT, parkir | Tombol cepat (KRL: cek nominal lalu simpan) |
| Saat ada notifikasi GoPay | Ketuk punggung iPhone dua kali (Shortcut) |
| Saat bayar tunai | Tombol **Catat Transaksi** |
| Malam hari, sekitar 2 menit | Buka Arivo, cek draf, tambahkan yang belum tercatat |
| Seminggu sekali | **Settings > Cek saldo mingguan** |
| Tiap gajian | Catat setoran dana darurat sebagai transfer, cek Budget dan Bills |

Pengingat malam opsional: **Settings > Reminders > Ingatkan catat tiap 21.45** membuat acara berulang di Google Calendar.

## Mencatat
- **Manual:** tombol **Catat Transaksi**, lalu pilih Keluar, Masuk, Tabung, atau Transfer. Saran dari riwayat bisa diketuk untuk mengisi form.
- **Tombol cepat:** KRL membuka form berisi Rp3.000 (tarif minimum), ubah bila jauh atau PP, lalu simpan. LRT dan parkir memakai nominal yang paling sering; bisa diurungkan.
- **Screenshot:** riwayat GoPay atau e-Money (Livin'), dibaca di perangkat.
- **Teks:** tempel teks notifikasi atau email, form terisi.
- **Shortcut iPhone:** lihat [notifikasi.md](notifikasi.md).
- **Email bank:** otomatis. Untuk memeriksa sekarang: **Settings > Sinkron > Periksa email bank sekarang**.


## Talangan kantor

1. Saat mencatat biaya untuk klien, centang **Diganti kantor**. Saldo berkurang, tetapi tidak dihitung pengeluaran.
2. Yang belum diganti tampil di beranda dan di Settings > **Talangan kantor**. Tidak ada batas waktu.
3. **Ekspor CSV untuk klaim** bila perlu lampiran.
4. Saat uang cair, pilih transaksinya, akun penerima, lalu **Sudah diganti**. Tidak perlu mencatat pemasukan lagi.
5. Ditolak kantor: buka transaksinya dari History dan hapus centangnya.

## Draf
Draf dari email dan Shortcut belum dihitung ke saldo. Periksa nominal, akun, kategori, dan tanggal, lalu **Simpan**. Draf yang tidak perlu dibuang.

Tanggal dan jam draf Shortcut mengikuti waktu Anda mengetuk, bukan waktu notifikasi.

## Menu
| Menu | Isi |
|---|---|
| Home | Ringkasan periode, insight, transaksi terakhir, pengingat |
| History | Daftar dan filter transaksi, ekspor CSV. Geser kiri untuk hapus, kanan untuk catat lagi |
| Assets | Kekayaan bersih. Harga saham, kripto, dan emas bisa mengikuti pasar |
| Bills | Tagihan sekali atau bulanan |
| Budget | Anggaran dan target tabungan |
| Reports | Grafik, rincian, dan unduh PDF |
| Settings | Tampilan, tanggal gajian, akun dan kategori, logo, data dan sinkron, pengingat |

## Tanpa internet
Aplikasi tetap bisa dibuka dan mencatat. Catatan terkirim saat online. Draf email dan harga pasar perlu internet.

## Pembaruan
Kalau muncul "Versi baru Arivo siap", ketuk **Perbarui**. Versi terpasang terlihat di **Settings > About**.

## Menambah perangkat
Buka alamat aplikasi, **Bagikan > Tambah ke Layar Utama**, lalu isi alamat web app dan kunci di **Settings > Sinkron Google Sheets & email bank**.
