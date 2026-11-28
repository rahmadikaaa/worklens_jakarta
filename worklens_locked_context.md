# WorkLens --- Locked Context & Current Understanding

**Status:** LOCKED --- Baseline pemahaman sementara\
**Tanggal:** 23 November 2026\
**Tujuan:** Mencatat hal-hal yang sudah diketahui dan disepakati sejauh
ini sebagai acuan diskusi dan desain berikutnya.

> Dokumen ini mengunci pemahaman saat ini, bukan mengunci seluruh
> keputusan arsitektur atau teknologi. Hal yang belum diputuskan tetap
> ditandai sebagai belum ditentukan.

------------------------------------------------------------------------

## 1. Konteks Sistem

WorkLens sedang diarahkan untuk mengelola dan menganalisis data
operasional yang diperbarui secara berkala.

Sumber data saat ini berasal dari Excel Online. Data diekspor secara
berkala menggunakan Power Automate, kemudian file CSV hasil ekspor
disimpan di SharePoint.

WorkLens akan mengambil CSV tersebut untuk diproses lebih lanjut melalui
Python-based Data Agent Harness.

## 2. Data Source & Acquisition

  -----------------------------------------------------------------------
  Area                                Pemahaman saat ini
  ----------------------------------- -----------------------------------
  Sumber data                         Excel Online

  Mekanisme pengambilan               Power Automate

  Frekuensi                           Diperbarui secara berkala

  Format hasil ekspor                 CSV

  Lokasi file hasil ekspor            SharePoint

  Peran SharePoint                    Tempat penyimpanan/distribusi CSV
                                      raw hasil ekspor
  -----------------------------------------------------------------------

Power Automate sudah dibuat untuk melakukan proses pengambilan atau
ekspor data secara berkala. WorkLens tidak perlu membangun ulang
mekanisme tersebut pada tahap ini.

## 3. Batasan Akses dan Pengelolaan Data

Batasan yang sudah dijelaskan:

1.  WorkLens dapat mengambil/membaca data dari sumber yang tersedia.
2.  WorkLens boleh mengubah salinan data yang sudah diambil untuk
    kebutuhan pemrosesan internal.
3.  WorkLens tidak dapat mengunggah kembali hasil perubahan ke sistem
    sumber atau Excel Online kantor.
4.  Hasil transformasi dan pengolahan WorkLens dikelola di sisi WorkLens
    sendiri.
5.  Tidak ada kebutuhan write-back ke sumber perusahaan dalam ruang
    lingkup yang dibahas saat ini.

Dengan demikian, batasannya bukan bahwa WorkLens sepenuhnya read-only.

Prinsip yang tepat untuk menggambarkan kondisi saat ini:

**Read-only source access, write-enabled internal data processing.**

## 4. Prinsip Data Ownership

Data perlu dipisahkan berdasarkan asal dan status pengolahannya.

### 4.1 Raw Data

-   Berasal dari CSV yang disimpan di SharePoint.
-   Merupakan representasi data hasil ekspor dari sumber.
-   Harus dipertahankan tanpa perubahan oleh proses transformasi
    WorkLens.
-   Setiap penerimaan file dapat disimpan sebagai snapshot tersendiri.

### 4.2 Processed Data

-   Merupakan salinan data yang dikelola WorkLens.
-   Dapat dinormalisasi, divalidasi, dihitung, dan diperkaya.
-   Dapat memuat hasil koreksi atau enrichment.
-   Tidak menggantikan nilai raw.

### 4.3 Intelligence Data

-   Berisi hasil analisis dan keluaran proses WorkLens.
-   Dapat mencakup KPI, insights, recommendations, dan reporting.
-   Harus dapat ditelusuri ke data dan proses yang menjadi dasarnya.

### Prinsip utama

1.  Source data tetap dipertahankan.
2.  Transformasi dilakukan di dalam WorkLens.
3.  Nilai raw dan nilai hasil pemrosesan tidak dicampur.
4.  Hasil perubahan internal tidak dikirim kembali ke sistem sumber.
5.  Hasil pemrosesan perlu memiliki keterlacakan ke sumbernya.

## 5. Arah Agent Architecture

Arah yang dipilih untuk pembahasan saat ini adalah membangun **Python
Data Agent Harness**.

Harness akan menjadi fondasi untuk mengatur proses pengolahan data dan
koordinasi agent.

Agent/komponen yang sudah dibahas sebagai kandidat tanggung jawab:

  -----------------------------------------------------------------------
  Agent                               Tanggung jawab yang direncanakan
  ----------------------------------- -----------------------------------
  Ingestion Agent                     Membaca dan memproses CSV yang
                                      diterima

  Data Quality Agent                  Memeriksa kualitas data dan
                                      mengidentifikasi anomali

  Reconciliation Agent                Membandingkan dataset antar-refresh
                                      dan mengidentifikasi perubahan

  Analysis Agent                      Menganalisis perubahan serta
                                      dampaknya terhadap metrik/KPI

  Reporting Agent                     Menyusun laporan hasil refresh,
                                      temuan, dan analisis
  -----------------------------------------------------------------------

Daftar tersebut merupakan arah desain yang dibahas, bukan pernyataan
bahwa seluruh agent sudah dibuat atau implementasinya sudah final.

## 6. Prinsip Kerja Agent Harness

Arah pendekatan yang dibahas:

-   Menggunakan Python sebagai fondasi.
-   Memiliki orchestrator untuk mengatur alur kerja agent.
-   Memisahkan pekerjaan deterministik dari pekerjaan yang membutuhkan
    AI.
-   Validasi, parsing, matching, dan perhitungan yang harus konsisten
    sebaiknya dijalankan melalui proses deterministik.
-   AI dapat digunakan untuk interpretasi, investigasi, analisis, dan
    rekomendasi.
-   Hasil pemrosesan harus dapat ditelusuri dan diaudit.
-   Agent bekerja pada data yang dikelola WorkLens, bukan mengubah
    sumber perusahaan.

Pendekatan implementasi harness (custom, framework, atau hybrid) belum
dikunci.

## 7. Storage dan Database

Belum ada keputusan final mengenai teknologi database maupun storage.

Hal-hal yang sudah jelas:

-   PostgreSQL bukan kewajiban yang sudah dikunci.
-   Arsitektur storage harus dipilih berdasarkan kebutuhan WorkLens.
-   Data raw, data hasil pemrosesan, metadata operasional, state agent,
    dan artifacts tidak harus disimpan dalam satu tempat.
-   Pemisahan tanggung jawab storage dapat dipertimbangkan ketika desain
    teknis disusun.

Berbagai opsi seperti PostgreSQL, object storage, dan analytical storage
pernah dibahas sebagai alternatif atau usulan. Belum ada pilihan final
yang ditetapkan.

## 8. Deployment

**Belum ditentukan.**

Pilihan deployment belum dikunci. Desain berikutnya tidak boleh
mengasumsikan bahwa WorkLens pasti berjalan di GCP, Azure, AWS,
on-premise, atau hybrid.

## 9. Hal yang Belum Diputuskan

Daftar berikut tetap terbuka dan tidak dianggap sebagai keputusan:

-   Teknologi database operasional.
-   Teknologi object/file storage untuk salinan dan snapshot WorkLens.
-   Apakah diperlukan data lakehouse atau analytical warehouse.
-   Pilihan framework atau implementasi custom untuk Agent Harness.
-   Mekanisme teknis integrasi SharePoint ke WorkLens.
-   Mekanisme notifikasi dari Power Automate ke WorkLens.
-   Strategi identifikasi record dan matching antarversi dataset.
-   Frekuensi refresh yang menjadi konfigurasi resmi.
-   Kebijakan approval sebelum dataset hasil pemrosesan dipublikasikan.
-   Target deployment dan infrastruktur runtime.
-   Teknologi queue/background processing.

## 10. Ringkasan Locked Context

Untuk menjaga konsistensi diskusi berikutnya, ringkasan yang dianggap
locked saat ini adalah:

1.  Data operasional berasal dari Excel Online.
2.  Power Automate mengekspor data secara berkala.
3.  Output ekspor berupa CSV dan disimpan di SharePoint.
4.  SharePoint menjadi lokasi CSV raw yang digunakan WorkLens.
5.  WorkLens dapat memproses dan mengubah salinan data secara internal.
6.  WorkLens tidak dapat mengunggah hasil perubahan kembali ke sistem
    sumber.
7.  Raw data harus dipisahkan dari processed data dan intelligence
    output.
8.  Arah pengembangan adalah Python Data Agent Harness.
9.  Ingestion, Data Quality, Reconciliation, Analysis, dan Reporting
    merupakan tanggung jawab agent yang sedang dipertimbangkan.
10. Database, storage implementation, framework agent, dan deployment
    belum diputuskan.

------------------------------------------------------------------------

**Aturan penggunaan dokumen:** Jadikan dokumen ini baseline konteks
untuk diskusi dan desain WorkLens berikutnya. Jangan mengubah hal yang
berstatus belum diputuskan menjadi keputusan final tanpa konfirmasi
eksplisit. Jika ada keputusan baru, perbarui dokumen dengan mencatat
perubahan status dan konteksnya.
