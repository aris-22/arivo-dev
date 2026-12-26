# API Arivo

**Versi 1.5.2** · 26 Des 2026

Satu alamat: web app Apps Script (`https://script.google.com/macros/s/<ID>/exec`).
`GET` hanya memastikan server hidup (balasan `{"ok":true,"app":"arivo"}`). Semua data lewat `POST` berisi JSON, `Content-Type: text/plain`.

```json
{ "key": "<KUNCI>", "action": "pull" }
```
Balasan: `{ "ok": true, ... }` atau `{ "ok": false, "error": "..." }`. Kunci tidak pernah ditaruh di URL.

## Aksi
| action | Isi tambahan | Balasan |
|---|---|---|
| ping | | |
| pull | | `transaksi[]`, `draf[]` (status baru), `state` |
| pull bertahap | `known: { bulan: { "2026-12": sidik }, state, logos }` | hanya bulan yang sidiknya berbeda, `bulan`, `sidik`, `ada`, serta `state` dan `logos` bila berubah |
| push | `upsert[]`, `remove[]` (id), `state` (opsional), `keepLogos` | `saved`, `removed` |
| addDrafts | `rows[]` | `added` |
| rejectDrafts | `sumber[]` | |
| scanEmail | | `added` |

- Kiriman bukan JSON yang diawali `arivo:<KUNCI>` diperlakukan sebagai teks layar dari Shortcut; balasannya kalimat biasa.
- `Laporan.gs` tidak punya aksi API: `laporanBulanan` dijalankan pemicu tiap tanggal 1.
- `push.upsert` menimpa baris ber-`id` sama. Wajib: `tanggal`, `jenis`, `akun`, `nominal` (bulat, bukan 0).
- `push.remove` menandai kolom `dihapus`; baris tetap ada di sheet untuk dipulihkan.
- Draf yang `sumber`-nya ikut di `upsert` otomatis berstatus `dicatat`.
- `addDrafts` melewati `sumber` yang sudah pernah ada.

## Tab spreadsheet
**transaksi**: `id, tanggal, jenis, akun, ke_akun, kategori, vendor, catatan, nominal, tag, tagihan_id, bulan_tagihan, target_id, sumber, merchant, diubah, dihapus`

**draf**: `id, tanggal, jam, jenis, akun, ke_akun, kategori, vendor, catatan, nominal, sumber, merchant, status (baru|dicatat|ditolak), alasan, dibuat`

**aturan**: `kata_kunci, vendor, kategori`

**pengaturan**: `kunci, nilai` (akun, kategori, tagihan, anggaran, target sebagai JSON; jangan diedit manual)

Nilai: `tanggal` = `YYYY-MM-DD`; `jenis` = `expense|income|transfer|adjust|save`; `nominal` = rupiah tanpa titik.

## Mencatat langsung di sheet
Tambahkan baris di `transaksi` (sudah final) atau `draf` (perlu dicek). `id` boleh kosong, diisi saat aplikasi sinkron. Untuk `draf`, isi `status` = `baru`. `akun` dan `kategori` memakai nama persis seperti di aplikasi.

```
| (id) | 2026-01-15 | expense | Cash | | Food & Beverage | Lunch | | 25000 |
```

## prices

`{ "action": "prices", "key": "…", "codes": ["BBCA"] }` → `{ "ok": true, "harga": { "BBCA": 9800 } }`

Harga saham IDX dari GOOGLEFINANCE (tertunda beberapa menit), memakai tab bantu `harga`. Perlu deploy ulang Apps Script versi baru.

## addText

`{ "action": "addText", "key": "…", "text": "teks hasil baca screenshot" }` → `{ "ok": true, "found": 1, "added": 1 }`

Mengenali kalimat notifikasi transaksi (kirim, bayar, terima) dan membuat draf. Teks tidak disimpan. Cara pasang di iPhone: [notifikasi.md](notifikasi.md). Perlu deploy ulang Apps Script versi baru.
