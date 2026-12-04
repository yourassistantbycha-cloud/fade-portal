# Catatan Audit Revisi Client — 30 November 2026

Dokumen ini menyimpan pemahaman kerja dari brief dan klarifikasi client untuk lima point revisi. Ini adalah catatan analisis, bukan spesifikasi implementasi final. Tidak ada data live yang diubah saat catatan ini dibuat.

## 1. Riwayat masa kerja dan atribusi handover

Rentang yang disampaikan client:

| Peran | Nama | Mulai | Berakhir |
|---|---|---|---|
| Manager | Ismail | 26 Februari | 25 Agustus |
| Manager | Aru | 1 Juli | Sekarang |
| Sales | Dimas | 9 Maret | 18 Agustus |
| Sales | Aryo | 13 April | 18 Agustus |
| Sales | Risma | 18 Mei | 29 Juli |
| Sales | Mey | 7 Agustus | 25 November |
| Sales | Niko | 3 Juni | Sekarang |
| Sales | Nurdin | 25 Juni | Sekarang |
| Sales | Akim | 1 September | Sekarang |
| Sales | Ronald | 4 September | Sekarang |
| Sales | Aldy | 10 November | Sekarang |

Tahun untuk tanggal-tanggal ini perlu mengikuti konteks master/periode bisnis dan diverifikasi sebelum disimpan sebagai tanggal penuh. Masa kerja bukan tanggal handover per toko atau invoice. Masa Manager Ismail dan Aru tumpang tindih dari 1 Juli sampai 25 Agustus; jangan menebak pemilik KPI dari rentang itu. Gunakan atribusi order yang eksplisit pada invoice bila sudah tersedia.

### Hasil pemeriksaan sumber invoice untuk point ini

Pemeriksaan read-only pada `Invoice_Collection` menemukan 395 invoice. Ada 81 invoice dengan `Sales_KPI_Order` milik anggota historis yang disebutkan (Ismail 35, Dimas 31, Aryo 9, Risma 5, Mey 1). Ini menunjukkan `Sales_Historis` tidak boleh dipakai sebagai pengganti pemilik order: `Sales_Historis` mencatat PIC saat toko di-onboard dan jumlah per nama berbeda dari `Sales_KPI_Order`.

Untuk 81 invoice tersebut, status saat ini di workbook adalah 66 `Lunas` dan 15 `Belum Bayar`. Kolom PIC saat ini mengarah ke Aru (25), Ronald (26), Akim (24), Niko (2), Nurdin (1), atau `No Sales` (3). Data ini mendukung pemisahan pemilik order dari PIC sekarang, tetapi status saat ini tidak membuktikan apakah invoice sudah lunas pada tanggal handover.

Ada 26 invoice pada kelompok ini dengan `Sales_KPI_Pembayaran` berbeda dari `Sales_KPI_Order`: 19 ditandai Aru, 3 Ismail, dan masing-masing 1 Nurdin, Niko, Akim, serta Ronald. Contoh yang perlu dikonfirmasi ke sumber adalah `SI.2026.06.00191`: order Dimas, PIC pembayaran Dimas, PIC saat ini Aru, status Lunas, dan tanggal bayar terakhir 20 Agustus, dua hari setelah akhir masa kerja Dimas yang diberikan. Ini belum tentu salah, tetapi tidak aman untuk mengganti atribusi berdasarkan tanggal masa kerja saja.

Workbook hanya menyediakan total terbayar dan tanggal pembayaran terakhir per invoice. Tidak ada tanggal handover per invoice/toko maupun ledger yang menunjukkan saldo dan cicilan pada saat handover. Karena itu, pembagian invoice menjadi “lunas sebelum handover” dan “dilimpahkan ke PIC baru” belum dapat dipastikan dengan akurat dari data yang tersedia. Tanggal masa kerja tampak merujuk ke 2026 dari konteks master, tetapi tahunnya tidak ditulis dalam jawaban client dan perlu dikonfirmasi sebelum menjadi data tanggal.

**Kesimpulan point 1:** gunakan `Sales_KPI_Order` untuk pemilik KPI order, `Sales_KPI_Pembayaran` untuk atribusi pembayaran yang diberikan sumber, dan `Sales_Saat_Ini`/`PIC_Performance` untuk PIC terkini. Jangan membuat tanggal handover atau mengubah PIC pembayaran secara otomatis dari tanggal resign. Implementasi klasifikasi status sebelum/sesudah handover menunggu tanggal efektif yang disetujui per invoice/toko dan data riwayat pembayaran yang memadai.

## 2. KPI penjualan dan penagihan

### Aturan bisnis dari client

- QTY penjualan dan **Revenue berdasarkan Invoice** melekat pada Sales yang memperoleh order, tanpa dipengaruhi status pembayaran.
- KPI penagihan melekat pada Sales yang menerima pembayaran.
- Contoh: order Ismail tetap menjadi penjualan Ismail. Jika Aru kemudian menerima pembayaran atas invoice itu, pembayaran tersebut menjadi KPI penagihan Aru.
- Target penagihan khusus Area Manager (Aru) direncanakan, tetapi belum ditetapkan. Jangan menghitung persentase pencapaian terhadap target nol atau target buatan.
- Dashboard perlu membantu membedakan pembayaran yang berasal dari order Sales itu sendiri dengan pembayaran hasil limpahan/handover.

### Tambahan arahan kartu Dashboard dari client

Brief tambahan: `Tabel_Revisi_Kartu_Dashboard_30_Nov_2026-v2.docx`. Screenshot lampiran mengonfirmasi susunan dan contoh label kartu.

Client meminta KPI `Revenue` dihilangkan sebagai kartu terpisah dan mengganti label nilai tagihan menjadi **Nilai Invoice**. Susunan yang diminta:

1. **Penjualan:** satu kartu bertumpuk, header “Penjualan”, metrik utama “Qty Berdasarkan Invoice”, lalu “Nilai Invoice” sebagai rincian bawah.
2. Hapus kartu **Revenue** yang berdiri sendiri karena nilainya sudah menjadi rincian pada kartu Penjualan.
3. Pertahankan kartu **Pembayaran Masuk** sebagai nominal kas masuk. Ganti keterangan “Kas masuk teratribusi” dengan teks “dari [xx] item terjual”.

QTY dan Nilai Invoice mengikuti pemilik order. Nominal Pembayaran Masuk mengikuti Sales penerima pembayaran, serta perlu dapat dibedakan antara tagihan sendiri dan hasil limpahan.

Arahan v2 menyebut jumlah **item terjual**, bukan unit terbayar. Interpretasi implementasi yang konsisten adalah memakai QTY berdasarkan invoice untuk periode dan cakupan Sales yang sedang dipilih pada dashboard, sebagai teks pendukung kartu pembayaran. Angka itu tidak boleh disebut QTY terbayar atau dihitung dari rasio rupiah pembayaran. Workbook memang belum memiliki `Qty_Terbayar` atau alokasi unit per transaksi.

### Kecocokan dengan logika aplikasi saat ini

Dashboard Admin dan Sales saat ini menampilkan kartu QTY penjualan, Revenue, dan Pembayaran Masuk secara terpisah. Mesin menghitung QTY dan revenue dari invoice atau `Sales_Monthly`, tetapi pembayaran masuk saat ini dibatasi berdasarkan PIC saat ini dan tanggal bayar terakhir. Kolom `Sales_KPI_Pembayaran` belum menjadi dasar scope pembayaran pada KPI. Maka perubahan point ini memerlukan penyesuaian logika atribusi, bukan sekadar mengganti judul kartu.

### Pembacaan data yang tersedia

Workbook `FADE_Master_5Sheet_Data_Lengkap Update Version.xlsx` memisahkan `Sales_KPI_Order`, `Sales_KPI_Pembayaran`, `Terbayar_IDR`, `Tgl_Bayar_Terakhir`, serta `KPI_ID Pembayaran` pada `Invoice_Collection`. Contoh invoice menunjukkan order Ismail dengan PIC sekarang Aru dan atribusi pembayaran Aru.

Namun, workbook saat ini mencatat total terbayar dan satu tanggal bayar terakhir per invoice, bukan satu baris untuk setiap transaksi pembayaran. Data tersebut belum cukup untuk membagi cicilan lintas tanggal atau antarpenagih secara presisi. Jika pembayaran dapat diterima oleh beberapa Sales, sumber perlu menyediakan transaksi individual setidaknya berisi ID invoice, tanggal bayar, nominal, dan Sales penerima.

Client menyebut ingin melihat QTY terbayar juga. Belum ada aturan atau data sumber yang menunjukkan berapa unit yang dianggap terbayar ketika invoice berisi beberapa SKU/harga dan hanya dibayar sebagian. Jangan menyimpulkan QTY terbayar dengan membagi nominal pembayaran terhadap total invoice.

## 3. Dashboard dan akses Sales historis

**Status: sudah tersedia dan diverifikasi di live.** Dashboard Sales historis memakai dataset bersama, sedangkan akun Sales hanya menghitung data yang terkait dengan dirinya: PIC sekarang, pemilik order, atau Sales penagih. Admin dan Manager dapat memilih serta meninjau semua Sales melalui dashboard dan rincian performa. Atribusi order, pembayaran, dan tanggung jawab outstanding tetap mengikuti aturan KPI pada poin 2.

Ismail memiliki riwayat jabatan Manager, tetapi akun aplikasinya `sales_ismail` ber-role `sales` dan memberi dashboard personal KPI Ismail. Akun Manager saat ini adalah Aru. Riwayat jabatan Ismail tidak otomatis memberikan hak akses Manager. Di Supabase, Ismail dan empat akun historis lain tetap memiliki profil Sales serta login; `fade_sales.is_active=false` menandai mereka tidak aktif pada roster, bukan penghapusan akun.

**Verifikasi live 30 November 2026:** login dan dashboard YTD diuji terpisah untuk Ismail, Dimas, Aryo, Risma, dan Mey. Kelimanya menampilkan invoice dan metrik masing-masing. Admin dan Manager Aru juga dapat membuka baris performa Ismail dan daftar invoice pembentuknya. Contoh silang yang diperiksa: invoice SI.2026.08.00145 tetap tercatat sebagai order Ismail, sementara Sales penagih dan PIC sekarang adalah Aru; akun Ismail dapat membaca detail invoice tersebut tanpa memperoleh role Manager.

**Klarifikasi cakupan KPI dashboard (perubahan lokal 1 Desember 2026):** penjualan dan jumlah invoice mengikuti tanggal invoice dalam periode terpilih; Pembayaran Masuk mengikuti Sales penagih dan invoice dengan tanggal bayar terakhir dalam periode terpilih; Outstanding dan Status Tagihan memakai seluruh invoice dengan PIC sekarang sampai tanggal snapshot data. Status Tagihan menampilkan jumlah invoice per status, sehingga persentasenya memakai satu basis hitung yang sama. Master hanya menyediakan total pembayaran per invoice dan tanggal bayar terakhir, bukan ledger transaksi per cicilan; karena itu alokasi nominal pembayaran per periode tetap bergantung pada batas data sumber tersebut.

## 4. Target kosong pada `Sales_Monthly`

Client mengonfirmasi target kosong pada November berarti target tidak ditetapkan; nilai aktual penjualan tetap valid. Representasi yang dimaksud adalah aktual tetap tampil, target/achievement ditampilkan sebagai belum ditetapkan, dan nilai kosong tidak dikonversi menjadi target nol.

Implementasi lokal menyelaraskan impor dengan keputusan ini: baris dengan target kosong tetap diterima, target disimpan sebagai belum ditetapkan, dan target angka nol eksplisit tetap dibedakan. Karena skema backend mewajibkan `target_qty` angka, nilai kolom ini disimpan sebagai 0 hanya sebagai nilai teknis; penanda `targetSet: false` di metadata menjadi sumber status target yang sebenarnya. UI tidak menghitung achievement dari target kosong atau menampilkan target kosong sebagai 0. Data aktual pada baris tetap disimpan.

## 5. Nama dan username Ronald

Nama tampil Sales adalah **Ronald** dan username login juga harus menjadi **`sales_ronald`**. Username lama `sales_roland` tidak dipertahankan. Perubahan label saja tidak cukup: roster, pemetaan importer, akun autentikasi/profil, dan referensi yang memakai username perlu diperiksa bersama sebelum aktivasi.

## Ringkasan status pemahaman

**Sudah jelas dari client:** atribusi penjualan vs penagihan; target kosong berarti tidak ditetapkan; Sales historis memerlukan dashboard sendiri; label dan username `Ronald` / `sales_ronald`.

**Masih perlu data/ketetapan untuk implementasi akurat:** transaksi pembayaran per cicilan (terutama bila lebih dari satu penagih); definisi dan sumber QTY terbayar; dan tanggal handover invoice/toko bila tanggal tersebut memang diperlukan terpisah dari `Sales_KPI_Order`. Cakupan akun historis yang sudah diterapkan adalah akses Sales personal berdasarkan PIC sekarang, pemilik order, atau penagih; Ismail menggunakan role Sales personal, bukan Manager.

**Batas saat ini:** workbook menyediakan atribusi KPI order dan pembayaran per invoice, tetapi belum menyediakan ledger transaksi pembayaran. Maka nominal pembayaran lintas penagih/tanggal dan QTY terbayar tidak boleh dianggap akurat hanya dari agregat per invoice.

## Catatan penyelesaian blocker point 1–2 (30 November 2026)

- Importer kini menormalkan header multi-baris/bercatatan seperti `Sales_Saat_Ini (PIC saat ini)`, memvalidasi pemilik order dan penagih terhadap roster Sales, serta mengizinkan PIC `No Sales` sebagai invoice tanpa PIC aktif. Baris tanpa PIC disimpan dengan `sales_id` kosong; migrasi backend harus membuat kolom tersebut nullable agar nilai sumber tidak dipalsukan menjadi Sales lain.
- Nama tampilan dan username aplikasi mengikuti keputusan client: `Ronald` dan `sales_ronald`. Nilai lama `Roland` di data/target dinormalisasi sebagai alias ke Ronald; username lama ditolak pada form login, sementara kode aplikasi masih menerjemahkan username baru ke identitas Auth lama `sales_roland@fade.invalid` sampai email Auth dapat diganti melalui alur kredensial yang aman.
- Scope KPI dipisahkan: Qty/Nilai Invoice mengikuti pemilik order, Pembayaran Masuk mengikuti Sales penagih, dan outstanding mengikuti PIC sekarang. Invoice yang dapat diakses akun Sales mencakup invoice yang beratribusi sebagai PIC sekarang, pemilik order, atau penagih. Pilihan filter Admin/Manager memuat seluruh nama dari tiga atribusi tersebut.
- Uji payload pada salinan master menghasilkan 395 invoice, 68 target bulanan (18 ditetapkan, 50 kosong), dan tiga invoice tanpa PIC aktif. Ketiga baris `No Sales` tetap mengarah ke pemilik order/penagih yang tertulis pada sumber.
- Validasi menemukan satu referensi reward yang tidak ada di `Invoice_Collection`: baris 227, `RWD-F8DE064C49FB6`, semula menunjuk `SI.2026.10.00144`. Salinan sumber terkoreksi dibuat di samping workbook asli sebagai `FADE_Master_5Sheet_Data_Lengkap Update Version - Reward Reference Fixed.xlsx`. Referensi diperbaiki ke `SI.2026.10.00170`, satu-satunya invoice Oktober pada toko MISTER VAPOR ACEH (`FADE-0031`); 50 pcs, nilai invoice Rp3.206.250, dan outstanding Rp3.206.250 cocok dengan baris invoice. Baris reward kini menandai invoice ditemukan dan membawa nilai/outstanding tersebut.
- Migrasi `202611300001_fade_invoice_attribution_scope.sql` telah dijalankan pada project Supabase production `nduzczauaibgwjuwhuod` setelah persetujuan eksplisit. Query baca-saja pascamigrasi mengonfirmasi roster `SLS-ROL:Ronald:sales_ronald`, kolom `fade_invoices.sales_id` nullable (`YES`), dan tiga policy atribusi untuk invoice, toko, reward. Query baca-saja terbaru mencocokkan invoice `SI.2026.10.00170` dengan MISTER VAPOR ACEH (`FADE-0031`), tanggal 31 Oktober 2026, nilai Rp3.206.250, pembayaran Rp0, outstanding Rp3.206.250. Record reward live `RWD-F8DE064C49FB6` sudah diperbaiki langsung dengan guard berdasarkan referensi lama dan nilai sumber, lalu query baca-saja mengonfirmasi `primaryInvoiceId=SI.2026.10.00170`, `invoiceMatchCount=1`, `sourceInvoiceValue=3206250`, dan `outstanding=3206250`. Workbook sumber terkoreksi tersedia lokal; unggah ulang belum dilakukan.
- Audit login live selesai pada 30 November untuk Admin Rina, Manager Aru, dan seluruh 10 akun Sales: Niko, Nurdin, Ronald, Akim, Aldy, Ismail, Dimas, Aryo, Risma, dan Mey. Setiap akun berhasil masuk dan menampilkan dashboard sesuai nama/role. Akun historis menunjukkan 0 pada November dengan target tidak ditetapkan (N/A), sesuai data sumber.
- Setelah deploy, tampilan Consignment Admin, Manager Aru, dan Sales Ronald diperiksa. Semua menampilkan nama `Ronald` dan filter status `Bayar Sebagian`, `Belum Dibayar`, serta `Lunas`; Admin/Manager memperlihatkan ringkasan 92 toko dan Sales Ronald melihat scope 17 toko. Alias lama pada snapshot hanya dinormalisasi di kode saat dibaca dan pada impor berikutnya; record Supabase yang sudah ada tidak diubah oleh deploy ini.
- Perbaikan normalisasi alias Consignment dikirim ke branch `develop` dalam commit GitHub `958e29a05e852273cc76f84a88dafa0bca0a48c3`; GitHub Pages run `46462122709` selesai dengan status sukses. Perubahan ini juga tercatat sebagai commit lokal `af560d9` dengan pohon kode yang sama. Koneksi Git lokal ke GitHub gagal karena resolusi DNS, sehingga ref lokal belum disinkronkan ke SHA GitHub. Catatan audit ini adalah perubahan lokal terpisah dan belum di-commit.
- Pada 30 November 2026, password Supabase Auth untuk tepat 10 akun Sales (5 aktif dan 5 historis) disamakan sesuai permintaan. Update memakai daftar email Sales eksplisit dan guard transaksi yang membatalkan perubahan jika jumlah akun cocok bukan 10. Admin dan Manager tidak termasuk. Password tidak dicatat di repository.
- Uji simulasi KPI, sintaks JavaScript/Python, validasi payload pada workbook terkoreksi, dan `git diff --check` sudah dijalankan. Migrasi schema live dan kode normalisasi alias Consignment sudah tayang. Poin 3 diverifikasi pada login lima Sales historis serta tampilan Admin dan Manager. Record reward live sudah dikoreksi dan diverifikasi; unggah ulang workbook sumber terkoreksi belum dilakukan. Nominal pembayaran tetap terbatas pada total pembayaran per invoice dan tanggal bayar terakhir di sumber; ledger pembayaran per transaksi belum tersedia.

## Verifikasi lanjutan — 1 Desember 2026

- Salinan master siap impor yang mempertahankan nilai cache rumus Excel disimpan sebagai `FADE_Master_5Sheet_Import_Ready_2026-12-01.xlsx` di folder sumber 30 November. Dibanding file asli, hanya lima sel koreksi referensi reward pada baris 227 yang berubah. File asli tetap disimpan.
- Salinan tersebut berhasil diunggah melalui halaman Admin live. Riwayat unggahan menunjukkan hasil sukses dan snapshot pemulihan. Query baca-saja Supabase setelah impor menunjukkan 395 invoice, 68 baris target, 311 reward, serta 3 invoice dengan PIC sekarang kosong. Distribusi PIC sekarang, termasuk Aru 144 invoice dan Ronald 38 invoice, cocok dengan master terbaru. Referensi reward yang dikoreksi ikut masuk dari sumber yang sudah diperbaiki.
- KPI Penjualan, Pembayaran Masuk, dan Outstanding diperiksa ulang untuk tanggal dan atribusi yang berbeda. Rincian Admin/Manager Outstanding kini memakai tanggal snapshot portofolio; rincian Sales tidak mencampur pembayaran sesudah tanggal data, dan Outstanding tidak lagi menampilkan rasio terhadap penjualan periode yang berbeda. Baris tanpa PIC (`No Sales`) tetap dapat dicakup oleh filter Admin/Manager, tetapi tidak menjadi nama Sales dalam tabel perbandingan performa.
- Login dan empat halaman utama berhasil dibuka secara terpisah untuk Admin Rina, Manager Aru, lima Sales aktif, dan lima Sales historis. Pada Sales Ronald, November memperlihatkan 0 invoice order dan Rp25.970.000 Outstanding dari 38 invoice dalam tanggung jawab PIC sekarang; label pada dashboard membedakan dua cakupan tersebut. Admin (termasuk Export), Manager, dan Sales Ronald diuji pada lebar 390, 856, dan 1440 px di seluruh halaman utama masing-masing tanpa overflow horizontal halaman.
- Perbaikan formulir login mencegah pengiriman bawaan browser ketika skrip belum siap, agar kredensial tidak masuk ke query URL. Tombol Masuk baru aktif setelah handler login terpasang. Commit `6239806` telah tayang melalui GitHub Pages run 104 yang sukses; pengaman pada halaman live dan login Admin/Manager tanpa query URL telah diverifikasi.
- Uji akses silang live: akun Niko yang membuka URL detail invoice di luar cakupannya diarahkan kembali ke daftar invoice Niko. Ini menambah pemeriksaan UI pada policy Supabase yang sudah diuji baca-saja sebelumnya.

**Batas data yang masih berlaku:** master belum berisi ledger pembayaran per transaksi, alokasi QTY terbayar per SKU, atau tanggal handover per invoice/toko. Karena itu, pembagian pembayaran lintas penagih/periode dan klasifikasi lunas sebelum handover tidak dapat direkonstruksi secara presisi dari file ini. Aplikasi menampilkan atribusi invoice sesuai kolom sumber dan tidak mengarang angka tersebut.
