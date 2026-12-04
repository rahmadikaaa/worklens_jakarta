# WorkLens: Laporan Progress

Checkpoint: 2026-11-29 (HEAD `d379c36`, ada perubahan yang belum di-commit). Disusun dari repository, git history, spec/tasks, ADR, dan hasil menjalankan test pada tanggal checkpoint.

Label: **Verified** = ada perintah, hasil, atau catatan verifikasi yang bisa dicek. **Implemented** = kode ada, belum ada bukti test terbaru. **Mock** = data sintetis. **Planned** = belum dibangun.

## 1. Vision dan tujuan awal

- Pertanyaan utama: "Apa yang sebaiknya kita automasi, dan seberapa besar dampaknya?" (`README.md`, `docs/PROJECT_VISION.md`).
- Prinsip: kebenaran data lebih dulu. Workbook sumber tidak diubah, setiap record bisa ditelusuri ke workbook, sheet, dan baris sumber (`AGENTS.md`).
- Arah Automation CoE (blueprint, orkestrasi API/shell, agent harness) hanya **Planned/Proposed**. Belum ada yang dibangun (`worklens_locked_context.md`, `docs/architecture/`).

## 2. Timeline

Git history hanya 4 commit, semuanya 2026-11-29. Tanggal sebelumnya diambil dari dokumen dan file log.

| Tanggal | Milestone | Sumber |
|---|---|---|
| s.d. 2026-11-17 | Phase 0-1: inisialisasi dokumen dan inspeksi workbook. Keputusan sumber Q-S1 s.d. Q-S6. Workbook acuan di-pin dengan SHA-256 | `SOURCE_OF_TRUTH.md`, `docs/DECISIONS/0004` |
| s.d. 2026-11-22 | Phase 2 (desain): domain model, arsitektur, skema, API, harness (semua Proposed). GT-1 s.d. GT-5 dicatat. Mockup UI (`worklens_p2`) dan inspeksi `source_sop` | `docs/IMPLEMENTATION_STATUS.md`, `docs/DECISIONS/0005-0008` |
| 2026-11-23 | ADR 0001: shell UI dan Overview diadopsi dari mockup ke `work_lens/ui` | `docs/DECISIONS/0001` |
| 2026-11-23 s.d. 27 | Import Excel (ADR 0002), service import lokal (ADR 0003), halaman Data Sources, Source Data, Overview, Workflows, Assessment | `docs/DECISIONS/`, `ui/app/`, log test 11-27 |
| 2026-11-27 | Run test terakhir yang tercatat sebelum Explorer: 108 unit UI, 70 e2e lulus | `ut.log`, `pw3.log` |
| 2026-11-28 | Spec Breakdown Activity Explorer: tabel provenance, query, API, UI, verifikasi live pada salinan DB | `.kiro/specs/breakdown-activity-explorer/verification.md` |
| 2026-11-29 | Commit: checkpoint awal (214 file), update spec, README | `git log` |

## 3. Arsitektur dan pendekatan development

- **Awal:** desain-dulu. Stack target FastAPI + PostgreSQL + Next.js (ADR 0005), dengan gate persetujuan (G1-G10, GT-1 s.d. GT-14). PostgreSQL tidak pernah di-provision.
- **Yang dibangun di `work_lens`:** prototype lokal satu pengguna. Python 3.12 stdlib `http.server` + SQLite + Next.js 16 static export. Satu dependency pihak ketiga: `openpyxl`. Service hanya bind ke loopback, dengan CORS allow-list dan header `X-WorkLens-Client` (ADR 0003).
- **Perbedaan dengan rencana:** stack yang berjalan berbeda dari ADR 0005. ADR 0003 masih berstatus **Proposed**, jadi konvergensi stack **belum diputuskan**.
- **Pendekatan:** spec-driven (requirements, design, tasks di `.kiro/specs/`), perubahan kecil dengan test sendiri, verifikasi pada salinan database, dan laporan hanya berisi hitungan, nomor baris, nama kolom, dan hash (tanpa nilai sumber).
- **Modul:** `excel_import`, `record_id`, `import_api`, `workflow_db`, `assessment_db`, `activity_db`, `ui/`.

## 4. Achievement utama

- Import `.xlsx` dengan validasi, preview (insert/update/unchanged/blocked), dan transaksi all-or-nothing (ADR 0002; `README.md`).
- Aturan integritas diterapkan di kode: duplikat persis diblok, header 37 kolom dijaga, `PRAGMA query_only` pada query baca Explorer (`tests/test_activity_db.py`, sesuai spec).
- Provenance sumber (workbook, sheet, baris) ditulis saat import. Tabel `source_workbook`, `activity_source`, `source_nonactivity_row` (spec `breakdown-activity-explorer`, tasks 1-2).
- Verifikasi workbook read-only (`python -m activity_db verify`) yang mereproduksi angka baseline: 3.489 Activity, 6 baris non-activity, 3.495 baris data, 252 Unreviewed. Hash database tidak berubah sebelum dan sesudah (`verification.md`).
- Workflow: pembuatan, perubahan Stage/Status, History. Pembuatan Workflow tidak menulis baris History (keputusan Approved).
- Review Activity Detail sebelum Workflow dibuat (spec `create-workflow-activity-detail`).
- Perbedaan antar lapisan sumber (baseline, workbook root, database) dicatat sebagai discrepancy tanpa label "error" (`source-state.md`).

## 5. Status fitur

| Fitur | Status | Catatan |
|---|---|---|
| Data Sources (import) | Implemented, Verified (e2e 11-27) | Berjalan terhadap service lokal |
| Source Data | Implemented, Verified (e2e 11-27) | Read-only |
| Overview | Implemented | `live_derived`. Menjumlah Workload dan menampilkan estimasi pengurangan. Ini bertentangan dengan calculation gate (lihat bagian 7) |
| Workflows (create, Stage/Status, History) | Implemented, Verified (e2e 11-27, tanpa Activity Detail) | Eligibility = Category Notes "To Be Automated". Ini interpretasi, bukan aturan bisnis resmi |
| Activity Detail sebelum create Workflow | Implemented. Test unit/backend lulus hari ini. e2e 4.1-4.4 belum dijalankan ulang | Perubahan belum di-commit |
| Assessment | Implemented, Verified (e2e 11-27) | Scope: Assessment Status bukan "Done". Interpretasi, bukan aturan resmi |
| Activity Explorer | Implemented, belum di-commit. Backend dan hitungan live Verified (11-28). e2e mock belum dijalankan ulang | Spec: draft. Task 0-12 ditandai selesai |
| Lifecycle & Pipeline, `/prototype/*` | **Mock** | Data sintetis |
| Halaman concept (Portfolio, Governance, Prioritization, Settings, dll.) | Placeholder berlabel | |
| Kalkulasi workload / metrik bisnis | **Planned**, belum disetujui | Q-B1 s.d. Q-B12 Unresolved |
| FastAPI + PostgreSQL | **Planned**, tidak dimulai | ADR 0005 |
| Agent harness (dev/runtime), AI adapter, Automation CoE | **Planned** | Hanya desain |
| Knowledge building (Part B spec Explorer) | **Planned** | Belum ada tasks |

## 6. Testing dan verification terakhir

Dijalankan ulang untuk laporan ini (2026-11-29):

| Perintah | Hasil |
|---|---|
| `python -m unittest discover -s tests` | 387 test, OK (151 detik). `WORKLENS_DB` tidak di-set |
| `npm run typecheck` (`ui/`) | exit 0 |
| `npm test` (`ui/`, Vitest) | 12 file, 133 test lulus |

Tidak dijalankan ulang (hasil terakhir dari catatan lama):

| Item | Bukti | Batasan |
|---|---|---|
| `npm run e2e` | `pw3.log` (2026-11-27): 70 lulus, 11 skipped | Terjadi sebelum Explorer dan Activity Detail ada. Spec menandai task verifikasi selesai, tetapi hasil tidak disimpan |
| `npm run build` | `build.log` (2026-11-27) | Sama |
| Explorer live (`explorer-live.spec.ts`) | `verification.md` (2026-11-28): 1 lulus. Total halaman = SQL langsung (3.509 / 272 Unreviewed / 2.787 Done) | Pada salinan DB, bukan DB utama |
| Lint | Tidak ada | |

Hasil verify workbook (`verification.md`): workbook acuan di `worklens2` cocok dengan harapan (3.489 / 6 / 3.495 / 252). Terhadap DB: 486 record berbeda, 20 hanya ada di DB, 272 Unreviewed. Workbook root `SOP L1 AGIT.xlsx` (hash berbeda, belum disetujui) punya 3.509 Activity, sama dengan DB.

## 7. Kondisi saat ini dan prioritas berikutnya

**Kondisi:**
- Prototype lokal berjalan. Database `data/worklens.db`: 3.509 record, 1 Workflow, tanpa provenance (belum re-import).
- 17 file berubah dan banyak file baru belum di-commit, termasuk seluruh `activity_db/`, `ui/app/activity-explorer/`, dan test Explorer.
- Tidak ada metrik bisnis yang disetujui.

**Temuan penting:**
1. **Dokumen status basi.** `docs/IMPLEMENTATION_STATUS.md` menyebut "Application code: None" dan menjelaskan `mockup/`, padahal aplikasi berjalan ada di repo ini. Status Phase di `AGENTS.md` juga sama. Dokumen ini belum bisa jadi rujukan status.
2. **Tegangan calculation gate.** Overview menjumlah Workload dan menampilkan estimasi pengurangan tanpa definisi yang disetujui (`AGENTS.md`). Screenshot di `next_plan.md` menampilkan angka serupa. Angka itu tidak diverifikasi di sini.
3. **Sumber belum dipilih.** Tiga lapisan berbeda: workbook acuan (36 kolom, 3.489 Activity), workbook root (37 kolom, 3.509), dan DB (3.509). Keputusan D1 dan D4 ada di owner. Kriteria 1.6 dan 7.4 belum bisa ditandatangani terhadap DB.
4. **Anomali data sumber.** Pergeseran kolom pada 14 baris (2808-2821) di `source_sop (version 1).xlsx` belum diperbaiki (TD-028).
5. **Riwayat git tipis.** Semua pekerjaan masuk dalam satu commit checkpoint, jadi timeline sebelum 11-29 tidak bisa diverifikasi dari git.
6. **Bukti e2e usang.** Run e2e dan build tercatat terakhir sebelum fitur terbaru.

**Prioritas berikutnya (usulan, perlu keputusan owner):**
1. Owner memutuskan D1 (workbook mana yang menjadi sumber) dan D4 (kapan re-import ke DB).
2. Jalankan `npm run build` dan `npm run e2e` pada kondisi sekarang, simpan hasilnya.
3. Commit pekerjaan Explorer dan Activity Detail setelah persetujuan.
4. Selaraskan `docs/IMPLEMENTATION_STATUS.md` dan `AGENTS.md` dengan kondisi repo.
5. Putuskan nasib kalkulasi di Overview terhadap calculation gate, lalu mulai definisi metrik (Q-B1 s.d. Q-B12).
6. Putuskan arah stack: tetap stdlib + SQLite atau ke FastAPI + PostgreSQL (ADR 0003 vs 0005).
