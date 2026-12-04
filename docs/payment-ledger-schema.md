# Skema ledger pembayaran FADE

Dashboard hanya menampilkan KPI kas per periode dari transaksi di `Payment_Ledger`. `Terbayar_IDR` dan `Tgl_Bayar_Terakhir` pada invoice tetap dipakai untuk status/saldo snapshot, tetapi tidak dianggap sebagai arus kas bulanan.

## Sheet `Payment_Ledger`

Satu baris untuk satu transaksi pembayaran. Satu invoice boleh memiliki beberapa baris dan satu invoice boleh dibayar oleh lebih dari satu Sales.

| Header | Wajib | Isi |
| --- | --- | --- |
| `Payment_ID` | Ya | ID transaksi yang unik dan tetap, misalnya nomor bukti pembayaran dari Finance |
| `Invoice_ID` | Ya | Harus cocok dengan satu `Invoice_ID` pada `Invoice_Collection` |
| `Tanggal_Pembayaran` | Ya | Tanggal transaksi benar-benar diterima |
| `Nominal_IDR` | Ya | Nominal transaksi positif dalam rupiah |
| `Sales_Penagih` | Ya | Nama Sales yang menerima/menagih pembayaran; harus cocok dengan roster akun |

Nominal ledger untuk setiap invoice harus sama dengan `Terbayar_IDR` pada `Invoice_Collection`. Jika tidak sama, impor ditolak dan menampilkan invoice yang perlu direkonsiliasi. Jangan menyalin total invoice terbayar ke setiap cicilan.

## Sheet opsional `Payment_Ledger_Allocation`

Gunakan hanya jika klien memerlukan QTY yang benar-benar terbayar. Satu baris untuk alokasi SKU pada suatu transaksi. Sheet ini harus menyertakan detail invoice yang memiliki SKU.

| Header | Wajib | Isi |
| --- | --- | --- |
| `Payment_ID` | Ya | Menghubungkan alokasi ke satu transaksi di `Payment_Ledger` |
| `SKU` | Ya | SKU yang ada di `Invoice_Detail` untuk invoice transaksi tersebut |
| `Qty_Dibayar` | Ya | Unit SKU yang dibayar pada transaksi itu |

Jumlah unit terbayar per SKU dari seluruh transaksi tidak boleh melebihi QTY SKU di invoice. Pembayaran dapat dicatat tanpa alokasi unit; dalam keadaan itu nominal kas tetap sah, tetapi QTY terbayar tidak tersedia.

## Dampak pada dashboard

- QTY terjual dan Nilai Invoice mengikuti invoice/pemilik order.
- Pembayaran Masuk dijumlahkan dari `Nominal_IDR` menurut `Tanggal_Pembayaran` dan Sales penagih.
- “Ditagih sendiri” atau “hasil limpahan” tidak dihitung dari satu PIC pembayaran di invoice. Jika dibutuhkan kembali, perbandingan harus diturunkan dari setiap transaksi ledger terhadap pemilik order invoice.
- Tanpa transaksi ledger, KPI pembayaran menampilkan “Belum tersedia”. Total terbayar invoice hanya tetap terlihat di detail status invoice.

Template header kosong:

- [Payment_Ledger.csv](templates/Payment_Ledger.csv)
- [Payment_Ledger_Allocation.csv](templates/Payment_Ledger_Allocation.csv)
