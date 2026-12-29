# Notifikasi jadi draf (iPhone XR, iOS 18)

**Versi 1.6.0** · 26 Des 2026

iOS 18 tidak mengizinkan aplikasi membaca notifikasi app lain. Jalurnya: screenshot, dibaca teksnya di iPhone, lalu teksnya dikirim ke web app Arivo.

**Syarat:** Apps Script dari versi 1.5.0 atau lebih baru.

Langkah lengkap dengan tombol salin ada di aplikasi: **Settings > Catat notifikasi GoPay dari iPhone**. Ringkasnya:

1. **Take Screenshot**
2. **Extract Text from Image**
3. **Text**: baris pertama `arivo:<kunci>`, baris berikutnya variabel hasil langkah 2
4. **Get Contents of URL**: alamat web app, Method **POST**, Request Body **File**, File = Text
5. **Show Notification**: variabel Contents of URL (berisi kalimat hasilnya)

## Pasang ke ketuk punggung
Pengaturan > Aksesibilitas > Sentuh > Ketuk Bagian Belakang > Ketuk Dua Kali > **Catat Arivo**.

## Pemakaian
- **GoPay:** buka layar "Berhasil bayar ke …" atau rincian transaksi dari riwayat GoPay (bayar merchant, transfer, tarik tunai), atau screenshotnya di Foto, lalu ketuk punggung dua kali.
- **Sea Bank:** buka "Rincian Transaksi" dari riwayat, ketuk punggung dua kali. Nomor rekening tidak disimpan.
- **Notifikasi:** tarik Pusat Notifikasi sampai notifikasinya terlihat, ketuk punggung dua kali.

Lalu buka Arivo dan cek draf.

## Yang perlu diketahui
- Bukti bayar memakai tanggal dan jam dari struknya. Butuh `Code.gs` 1.10.8 (GoPay) atau 1.10.7 (Sea Bank).
- Draf dari notifikasi: tanggal dan jam mengikuti waktu Anda mengetuk, bukan waktu notifikasi. Untuk notifikasi kemarin, ubah tanggalnya di draf.
- Screenshot yang sama di hari yang sama tidak membuat draf ganda. Akibatnya, dua pembayaran yang persis sama (akun, nominal, tujuan) dari dua screenshot terpisah hanya tercatat sekali.
- Kalimat yang sudah dikenali: gaya GoPay ("Rp… sent to / paid to / received from") dan padanan Indonesianya. Notifikasi SeaBank dan bank lain perlu contoh asli untuk dipastikan.
- Teks seluruh layar ikut terkirim ke Google Apps Script milik Anda sendiri. Server hanya membuat draf, mengabaikan baris berisi OTP, dan tidak menyimpan teksnya.
- Shortcut berisi kunci sinkron: jangan dibagikan ke siapa pun.
