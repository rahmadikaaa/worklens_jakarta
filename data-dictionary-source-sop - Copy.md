x# Data Dictionary --- Source SOP

> Dokumen ini menjelaskan 37 kolom pada worksheet `Sheet1` dari
> `source_sop (version 1).xlsx`. Definisi disusun dari nama kolom dan
> contoh nilai aktual. Interpretasi yang belum didukung definisi resmi
> ditandai sebagai perlu konfirmasi.

## 1. Ringkasan file

-   Worksheet: `Sheet1`
-   Baris data: 3,522
-   Jumlah kolom: 37
-   Formula Excel aktif yang ditemukan: 0
-   Seluruh angka keterisian di bawah dihitung dari nilai non-null; sel
    berisi spasi dapat tetap terhitung sebagai non-null.

## 2. Pengelompokan Input -- Progress -- Output

  -----------------------------------------------------------------------
  Kelompok                Makna                   Contoh kolom
  ----------------------- ----------------------- -----------------------
  Input                   Identitas aktivitas,    DIV, DEPT, APPS,
                          organisasi, aplikasi,   ACTIVITY NAME, Number
                          dokumentasi, dan        Activity, Durasi
                          parameter baseline      (Menit), Event Per
                                                  Month

  Progress                Status, assessment,     Status, Assessment
                          assignment, fase, dan   Status, Team QC, Action
                          dependency/tindak       by, Phase, Prerequisite
                          lanjut                  

  Output                  Klasifikasi hasil       Category Notes,
                          assessment,             Improvement Category,
                          tindakan/solusi, dan    Category Action, Durasi
                          pengukuran setelah      after, Workload after,
                          improvement             Tools Automation

  Referensi / metadata    Link, SOP, atau penanda Link IDP, Link
                          pendukung yang tidak    Confluence, SOP Name,
                          selalu merupakan status FMC/Mobile
                          proses                  
  -----------------------------------------------------------------------

**Catatan:** pengelompokan ini bersifat fungsional dan tidak eksklusif.
Beberapa kolom dapat menjadi input bagi satu proses dan output bagi
proses lain. Penetapan final perlu disepakati dengan pemilik
proses/data.

## 3. Data dictionary 37 kolom

  -------------------------------------------------------------------------------------------------------------------------------------------------------
             No. Nama kolom                         Domain              Definisi / interpretasi                             Kelompok      Keterangan data
  -------------- ---------------------------------- ------------------- --------------------------------------------------- ------------- ---------------
               1 `DIV`                              Identitas           Nama divisi pemilik aktivitas. Contoh nilai: IT     Input         Terisi pada
                                                    organisasi          CFB, IT BDC, IT BITE.                                             3.504 dari
                                                                                                                                          3.522 baris
                                                                                                                                          data.

               2 `CONCAT`                           Identitas gabungan  Teks gabungan yang mengombinasikan aplikasi,        Input / key   Terisi 3.520
                                                                        aktivitas, dan dalam beberapa kasus objek/host.     kandidat      baris; jangan
                                                                        Contoh:                                                           anggap sebagai
                                                                        `AdServer - Restart Redis Service - offdeckpdb1`.                 primary key
                                                                        Makna aturan pembentukannya perlu dikonfirmasi.                   unik sebelum
                                                                                                                                          diuji.

               3 `DEPT`                             Organisasi          Nama departemen pemilik aktivitas.                  Input         Terisi 3.504
                                                                                                                                          baris.

               4 `APPS`                             Aplikasi            Nama aplikasi atau sistem terkait aktivitas.        Input         Terisi 3.509
                                                                                                                                          baris.

               5 `APP PRIORITY`                     Kritikalitas        Prioritas aplikasi. Contoh nilai: Business          Input /       Terisi 3.461
                                                    aplikasi            Critical, Mission Critical, Business Important,     referensi     baris.
                                                                        Business Support.                                                 

               6 `TYPE ACTIVITY`                    Jenis aktivitas     Jenis aktivitas sebagaimana dicatat di sumber.      Input         Terisi 3.509
                                                    sumber              Contoh: Incident Handling, Service Request,                       baris.
                                                                        Housekeeping, Audit Compliance, Change Management.                

               7 `ACTIVITY NAME`                    Nama aktivitas      Nama spesifik pekerjaan yang dilakukan.             Input         Terisi 3.520
                                                                                                                                          baris.

               8 `Link IDP`                         Dokumentasi         Tautan ke halaman IDP terkait aktivitas.            Referensi     Hanya 2 baris
                                                                                                                                          terisi; bukan
                                                                                                                                          berarti seluruh
                                                                                                                                          aktivitas wajib
                                                                                                                                          memiliki IDP.

               9 `Link Confluence`                  Dokumentasi         Tautan ke halaman Confluence/runbook terkait        Referensi     Terisi 3.360
                                                                        aktivitas.                                                        baris.

              10 `Number Activity`                  Parameter volume    Jumlah unit/objek aktivitas yang dihitung dalam     Input         Terisi 3.422
                                                                        satu pelaksanaan. Definisi satu unit perlu          pengukuran    baris.
                                                                        mengikuti proses bisnis pemilik data.                             

              11 `Durasi (Menit)`                   Parameter waktu     Durasi pelaksanaan sebelum improvement, dalam       Input         Terisi 3.244
                                                    awal                menit. Perlu dipastikan apakah nilai per unit atau  pengukuran    baris.
                                                                        total per pelaksanaan.                                            

              12 `Event Per Month`                  Frekuensi           Frekuensi kejadian aktivitas per bulan. Nilai       Input         Terisi 3.174
                                                                        pecahan juga ditemukan.                             pengukuran    baris.

              13 `Workload`                         Beban kerja awal    Nilai workload sebelum improvement, disimpan        Output        Terisi 3.080
                                                                        sebagai nilai di workbook. Secara konseptual dapat  pengukuran /  baris; tidak
                                                                        berkaitan dengan Number Activity × Durasi × Event   nilai         ada formula
                                                                        Per Month, tetapi formula resmi perlu dikonfirmasi. tersimpan     Excel aktif
                                                                                                                                          yang ditemukan.

              14 `Durasi after`                     Durasi setelah      Durasi target/hasil setelah improvement, dalam      Output /      Terisi 3.080
                                                    improvement         menit. Perlu dikonfirmasi apakah estimasi atau      target        baris.
                                                                        realisasi aktual.                                   pengukuran    

              15 `Workload after`                   Beban kerja setelah Nilai workload setelah improvement, disimpan        Output        Terisi 3.080
                                                    improvement         sebagai nilai di workbook. Formula dan status       pengukuran /  baris; tidak
                                                                        estimasi vs aktual perlu dikonfirmasi.              nilai         ada formula
                                                                                                                            tersimpan     Excel aktif
                                                                                                                                          yang ditemukan.

              16 `Automation/Manual`                Mode pelaksanaan    Menandai apakah aktivitas dilakukan Manual atau AO. Progress /    Nilai yang
                                                                        AO tampak sebagai label yang digunakan sumber;      kondisi saat  ditemukan:
                                                                        kepanjangannya perlu dikonfirmasi.                  ini           Manual dan AO.

              17 `FMC/Mobile`                       Kanal/lingkungan    Penanda FMC, Mobile, atau kombinasi FMC & Mobile.   Input /       Terisi 3.065
                                                                        Definisi resmi FMC perlu dikonfirmasi.              metadata      baris.

              18 `Team QC`                          Penanggung jawab QC Nama tim atau personel QC yang terkait dengan       Progress /    Terisi 3.281
                                                                        aktivitas.                                          assignment    baris.

              19 `SOP Name`                         Dokumen prosedur    Nama SOP atau prosedur yang menjadi acuan           Referensi     Terisi 2.861
                                                                        aktivitas.                                                        baris.

              20 `Status`                           Status terkini      Status aktivitas sebagaimana dicatat pada kolom     Progress      Terisi 3.172
                                                                        status saat ini. Nilai contoh: DONE dan Take Out                  baris;
                                                                        (variasi kapitalisasi juga ditemukan).                            standardisasi
                                                                                                                                          nilai
                                                                                                                                          disarankan.

              21 `Status (Old)`                     Status sebelumnya   Kolom status versi lama, dapat digunakan untuk      Progress /    Terisi 3.164
                                                                        membandingkan perubahan status jika definisi dan    historis      baris.
                                                                        waktu snapshot tersedia.                                          

              22 `TYPE ACTIVITY2`                   Klasifikasi         Kategori aktivitas yang lebih terstandardisasi.     Klasifikasi / Terisi 3.237
                                                    aktivitas hasil     Contoh: Alert & Incident, Service Request &         progress      baris.
                                                    pengelompokan       Complaint Handling, Audit, Change, Daily Activity.  analisis      

              23 `Improvement Category`             Kategori            Klasifikasi kondisi atau pendekatan improvement.    Output        Terisi 3.237
                                                    improvement         Contoh nilai: As Is, Automation, Dismantled.        assessment    baris.

              24 `Additional Notes`                 Catatan tambahan    Catatan bebas yang menjelaskan konteks, kondisi,    Progress /    Terisi 3.202
                                                                        atau rencana aktivitas. Contoh: Need further        catatan       baris.
                                                                        assessment, Already automate, Create alert.                       

              25 `Assessment Status`                Status assessment   Penanda status penyelesaian assessment. Nilai yang  Progress      Terisi 2.787
                                                                        terlihat pada data antara lain Done.                assessment    baris; nilai
                                                                                                                                          selain Done
                                                                                                                                          perlu diperiksa
                                                                                                                                          jika ada.

              26 `Category Notes`                   Hasil/keterangan    Keterangan kategori hasil assessment. Contoh: To Be Output        Terisi 3.230
                                                    assessment          Automated, Not Possible Automate, Already           assessment    baris; variasi
                                                                        Automation, Dismantled, Not Yet Solution.                         kapitalisasi
                                                                                                                                          ditemukan.

              27 `Tools`                            Teknologi yang      Tools atau platform yang terkait dengan pelaksanaan Input teknis  Terisi 1.377
                                                    digunakan/terkait   aktivitas. Contoh: OS, GUI - WEB, AWS, Grafana,     / referensi   baris.
                                                                        Splunk.                                                           

              28 `Action by`                        Pelaksana action    Pihak atau level yang melakukan/menangani action.   Progress /    Terisi 717
                                                                        Contoh nilai: L1, Part of L2, AION.                 assignment    baris.

              29 `Category Action`                  Jenis tindakan      Label jenis tindakan atau solusi. Contoh: Smart     Output /      Terisi 137
                                                    solusi              Healing, Auto Monitoring, Self Service Request,     rencana       baris.
                                                                        Shellscript.                                        tindakan      

              30 `Prerequisite`                     Prasyarat           Kondisi atau hal yang harus dipenuhi sebelum        Dependency /  Terisi 21
                                                                        tindakan/improvement dapat dilakukan. Contoh yang   progress      baris; sebagian
                                                                        ditemukan: As Is, need confirm. Definisi baku belum               nilai tampak
                                                                        tersedia.                                                         kosong-spasi.

              31 `New Improvement Category Fixed`   Kategori            Kategori improvement versi fixed/revisi. Contoh: To Output /      Terisi 3.270
                                                    improvement yang    Be Automated, As Is, Automation, Old Dismantled,    revisi        baris; nilai
                                                    diperbarui          New Dismantled. Arti suffix Old/New perlu           assessment    `0` juga
                                                                        dikonfirmasi.                                                     ditemukan dan
                                                                                                                                          perlu ditinjau.

              32 `Confirmation Tower/L2`            Konfirmasi Tower/L2 Kolom untuk konfirmasi dari Tower atau level 2.     Progress /    Seluruh 3.522
                                                                        Arti proses, pihak pemberi konfirmasi, dan kapan    approval      baris kosong.
                                                                        wajib diisi perlu dikonfirmasi.                                   

              33 `Support Needed`                   Dukungan yang       Kolom untuk mencatat kebutuhan dukungan. Nilai yang Progress /    Terisi 14
                                                    dibutuhkan          ditemukan sangat sedikit; salah satu contoh adalah  dependency    baris.
                                                                        Phase 1 sehingga semantik perlu dikonfirmasi.                     

              34 `Phase`                            Tahap/fase          Penanda fase pengerjaan atau pengelompokan. Contoh  Progress      Terisi 3.284
                                                                        nilai: Phase 1, Phase 2. Nilai lain perlu diperiksa               baris.
                                                                        karena kolom ini mungkin memuat kategori yang tidak               
                                                                        seragam.                                                          

              35 `Ops Activity`                     Klasifikasi         Label terkait aktivitas operasional. Contoh:        Klasifikasi   Terisi 3.237
                                                    aktivitas           Workaround, Ops Activity, Not Automate, Aion.       output        baris.
                                                    operasional         Definisi dan aturan kategorisasi perlu                            
                                                                        dikonfirmasi.                                                     

              36 `Tools Automation`                 Tools/solusi        Nama tools atau pendekatan automation yang          Output /      Terisi 3.223
                                                    automation          digunakan/direncanakan. Contoh: Not Automate, Shell solusi        baris.
                                                                        Script, AION, BMC, Grafana, Jenkins, CICD.                        

              37 `Module AO`                        Modul Automation    Nama modul AO yang terkait. Contoh: Splunk, Splunk, Output /      Terisi 9 baris.
                                                    Office              db. Kepanjangan AO dan daftar modul baku perlu      metadata      
                                                                        dikonfirmasi.                                       solusi        
  -------------------------------------------------------------------------------------------------------------------------------------------------------

## 4. Catatan khusus untuk pengukuran workload

Kolom yang terkait:

-   `Number Activity`
-   `Durasi (Menit)`
-   `Event Per Month`
-   `Workload`
-   `Durasi after`
-   `Workload after`

Formula konseptual yang mungkin digunakan:

``` text
Workload = Number Activity × Durasi (Menit) × Event Per Month
Workload after = Number Activity × Durasi after × Event Per Month
```

**Penting:** formula di atas adalah hipotesis perhitungan berdasarkan
nama kolom dan contoh data, bukan formula Excel yang terbukti.
Pemeriksaan workbook menemukan tidak ada formula Excel aktif. Karena
itu, validasi rumus, satuan, pembulatan, dan status estimasi/realisasi
harus dilakukan dengan pemilik data sebelum dipakai sebagai KPI resmi.

Pengurangan workload dapat dihitung secara konseptual sebagai:

``` text
Workload Reduction = Workload - Workload after
Workload Reduction (%) = (Workload - Workload after) / Workload × 100%
```

Jangan menghitung persentase jika `Workload` kosong atau nol. Pisahkan
nilai negatif (workload after lebih besar) untuk investigasi, bukan
otomatis dianggap error.

## 5. Kualitas dan kelengkapan data yang terlihat

  Kolom                                Terisi   Kosong (dari 3.522)
  ---------------------------------- -------- ---------------------
  `DIV`                                 3,504                    18
  `CONCAT`                              3,520                     2
  `DEPT`                                3,504                    18
  `APPS`                                3,509                    13
  `APP PRIORITY`                        3,461                    61
  `TYPE ACTIVITY`                       3,509                    13
  `ACTIVITY NAME`                       3,520                     2
  `Link IDP`                                2                 3,520
  `Link Confluence`                     3,360                   162
  `Number Activity`                     3,422                   100
  `Durasi (Menit)`                      3,244                   278
  `Event Per Month`                     3,174                   348
  `Workload`                            3,080                   442
  `Durasi after`                        3,080                   442
  `Workload after`                      3,080                   442
  `Automation/Manual`                   3,237                   285
  `FMC/Mobile`                          3,065                   457
  `Team QC`                             3,281                   241
  `SOP Name`                            2,861                   661
  `Status`                              3,172                   350
  `Status (Old)`                        3,164                   358
  `TYPE ACTIVITY2`                      3,237                   285
  `Improvement Category`                3,237                   285
  `Additional Notes`                    3,202                   320
  `Assessment Status`                   2,787                   735
  `Category Notes`                      3,230                   292
  `Tools`                               1,377                 2,145
  `Action by`                             717                 2,805
  `Category Action`                       137                 3,385
  `Prerequisite`                           21                 3,501
  `New Improvement Category Fixed`      3,270                   252
  `Confirmation Tower/L2`                   0                 3,522
  `Support Needed`                         14                 3,508
  `Phase`                               3,284                   238
  `Ops Activity`                        3,237                   285
  `Tools Automation`                    3,223                   299
  `Module AO`                               9                 3,513

Temuan yang perlu ditindaklanjuti:

1.  `Confirmation Tower/L2` kosong pada seluruh baris. Konfirmasi apakah
    kolom belum digunakan, opsional, atau proses konfirmasinya dicatat
    di tempat lain.
2.  `Link IDP`, `Category Action`, `Action by`, `Prerequisite`,
    `Support Needed`, dan `Module AO` hanya terisi pada sebagian kecil
    baris. Tetapkan apakah memang opsional atau wajib pada kondisi
    tertentu.
3.  `Status`, `Status (Old)`, `Category Notes`, `Tools Automation`, dan
    `FMC/Mobile` memiliki variasi penulisan/capitalization atau variasi
    label. Buat kamus nilai baku sebelum agregasi.
4.  `New Improvement Category Fixed` memiliki nilai `0`; pastikan apakah
    itu kode sah, placeholder, atau data yang belum dinormalisasi.
5.  `CONCAT` terisi hampir seluruhnya, tetapi tetap perlu diuji
    keunikannya sebelum dipakai sebagai ID utama.
6.  `Phase` dan `Support Needed` perlu definisi bisnis yang lebih tegas
    agar tidak terjadi pencampuran antara fase, jenis aktivitas, dan
    kebutuhan dukungan.

## 6. Pertanyaan klarifikasi kepada data owner

1.  Apa definisi resmi `CONCAT`, dan apakah ada ID aktivitas yang stabil
    dan unik?
2.  Apa satuan `Number Activity` dan apakah `Durasi (Menit)` dihitung
    per unit atau per pelaksanaan?
3.  Apakah `Event Per Month` merupakan rata-rata, aktual bulanan, atau
    proyeksi?
4.  Apakah `Workload` dan `Workload after` merupakan estimasi, target,
    atau realisasi?
5.  Apa arti resmi `AO` pada `Automation/Manual`, `Tools Automation`,
    dan `Module AO`?
6.  Apa arti `FMC` pada `FMC/Mobile`?
7.  Apa perbedaan operasional antara `Improvement Category`,
    `Category Notes`, dan `New Improvement Category Fixed`?
8.  Apakah `Status` dan `Status (Old)` memiliki definisi status dan
    waktu snapshot yang terdokumentasi?
9.  Kapan `Confirmation Tower/L2` wajib diisi, dan siapa pemilik
    konfirmasinya?
10. Apa definisi dan aturan pengisian `Phase`, `Ops Activity`,
    `Category Action`, dan `Support Needed`?

## 7. Prinsip penggunaan

-   Pertahankan nilai sumber; jangan menimpa data asli saat normalisasi.
-   Simpan nilai mentah dan nilai hasil standardisasi secara terpisah.
-   Jangan menyimpulkan status progress hanya dari satu kolom tanpa
    aturan bisnis.
-   Bedakan target/estimasi improvement dengan realisasi aktual.
-   Setiap KPI turunan harus menyimpan definisi, rumus, satuan, periode,
    dan sumber kolom.
-   Kolom yang kosong tidak otomatis berarti salah; validasi kewajiban
    pengisian berdasarkan tahap proses.

------------------------------------------------------------------------

*Status dokumen: draft data dictionary berbasis inspeksi workbook;
menunggu validasi data owner.*
