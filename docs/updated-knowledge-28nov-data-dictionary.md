# Updated Knowledge — Operational Activity Dataset (28 Nov Snapshot)

**Source:** `28nov(1).xlsx`, Sheet1. **Snapshot:** 3,531 rows × 37 columns. This document is a data dictionary and knowledge update; it does not overwrite the source workbook.

## 1. Dataset overview

- Rows: **3,531**
- Columns: **37**
- `CONCAT` is populated for all rows and unique in this snapshot (3,531 unique values).
- The dataset is a mixed operational inventory: activity identity/context, volume and workload, current/future handling, classification/assessment, ownership, documentation, tools, implementation phase, and automation solution metadata.
- Values are not fully normalized: multiple spellings/casing, mixed numeric/text durations and frequencies, blanks, and some category fields with inconsistent labels.

## 2. Column-by-column data dictionary

| # | Column | Meaning / purpose | Snapshot coverage | Observed values / notes | Data-quality / interpretation notes |
|---:|---|---|---:|---|---|
| 1 | `DIV` | Divisi/organizational division that owns or is associated with the activity. | 3,514/3,531 (99.5%) | IT CFB; IT BDC; IT BITE | 17 rows blank; organizational values should be controlled vocabulary. |
| 2 | `CONCAT` | Composite display/key text combining application, activity, and contextual identifier (e.g., server/environment). All 3,531 values are unique in this snapshot. | 3,531/3,531 (100.0%) | AdServer - Restart Redis Service - offdeckpdb1; AdServer - Redis Sentinel Service - offdeckpdb1; AdServer - Restart Redis Service - offdeckpdb2; AdServer - Redis Sentinel Service - offdeckpdb2; AdServer - Cek Campaign Offdeck AdServer; … (3,531 distinct) | Unique in current snapshot; candidate natural identifier but uniqueness should be rechecked after updates. |
| 3 | `DEPT` | Department/team or organizational unit code. | 3,514/3,531 (99.5%) | PFIP; ENDIGI; CSOM; CTEOPM; ByU & IoT; IPOM | 17 rows blank; organizational values should be controlled vocabulary. |
| 4 | `APPS` | Application/system/service where the activity is performed. | 3,519/3,531 (99.7%) | AdServer; Agnosd; SA PCC; UFO; MyTelkomsel; … (127 distinct) | 12 rows blank. |
| 5 | `APP PRIORITY` | Business criticality/priority classification of the application. | 3,471/3,531 (98.3%) | Mission Critical; Business Important; Business Critical; Business Support | 48 rows blank; controlled vocabulary should be confirmed. |
| 6 | `TYPE ACTIVITY` | Original/primary activity type classification. | 3,519/3,531 (99.7%) | Service Request; Housekeeping; Incident Handling; Monitoring and Alerting; Complaint Handling; Daily Activity; Audit Compliance; Change Management | Normalize Monitoring vs Monitoring and Alerting variants. 12 rows blank; includes duplicate/near-duplicate labels. |
| 7 | `ACTIVITY NAME` | Name/description of the operational activity. | 3,531/3,531 (100.0%) | Restart Redis Service - offdeckpdb1; Redis Sentinel Service - offdeckpdb1; Restart Redis Service - offdeckpdb2; Redis Sentinel Service - offdeckpdb2; Cek Campaign Offdeck AdServer; … (3,289 distinct) |  |
| 8 | `Link IDP` | Link to IDP/internal documentation or process page, when available. | 2/3,531 (0.1%) | https://idp.telkomsel.co.id/khub/khub/spaces/it-ao/pages/marina-parameter-setting; https://idp.telkomsel.co.id/khub/khub/spaces/it-ao/pages/marina-provide-role-log-activity-aplikasi-marina | Only 2 rows populated. |
| 9 | `Link Confluence` | Link to Confluence/runbook evidence for the activity. | 3,364/3,531 (95.3%) | https://confluence.telkomsel.co.id/display/ITOPSRunbook/AdServer+-+Restart+Service; https://confluence.telkomsel.co.id/display/ITOPSRunbook/AdServer+-+Cek+Campaign+Offdeck+AdServer; https://confluence.telkomsel.co.id/display/ITOPSRunbook/AdServer+-+Create+User+CMS+Offdeck+AdServer; https://confluence.telkomsel.co.id/display/ITOPSRunbook/AgnosD+-+Cronjob+Auto+Housekeeping; https://confluence.telkomsel.co.id/display/ITOPSRunbook/AgnosD+-+Restart+Service; … (1,864 distinct) | 167 rows blank; links should be checked for validity. |
| 10 | `Number Activity` | Activity count/quantity field. In this snapshot, 3,432 populated values are 1; intended semantics/frequency need confirmation. | 3,432/3,531 (97.2%) | 1.0 | Populated values are all 1; field semantics and intended aggregation need confirmation. |
| 11 | `Durasi (Menit)` | Estimated/recorded duration for one activity occurrence, in minutes. Contains numeric and text values such as '30 menit'; normalization needed. | 3,244/3,531 (91.9%) | 15; 10; 20; 180; 60; … (28 distinct) | Numeric normalization and unit validation required. 287 rows blank; mixed values (numeric and text). |
| 12 | `Event Per Month` | Monthly frequency/number of events. Values include fractions and strings; unit and period should be confirmed. | 3,174/3,531 (89.9%) | 1; 0; 0.333333333; 30; 4; … (35 distinct) | Numeric normalization and unit validation required. 357 rows blank. |
| 13 | `Workload` | Calculated workload for the period, apparently Duration × Event Per Month (subject to validation); units likely minutes/month. | 3,080/3,531 (87.2%) | 15.0; 0.0; 20.0; 180.0; 60.0; … (53 distinct) | Numeric normalization and unit validation required. Likely duration × monthly frequency; validate formula and unit before treating as authoritative. 451 rows blank. |
| 14 | `Durasi after` | Estimated duration after improvement/automation, per occurrence, in minutes. | 3,080/3,531 (87.2%) | 1.5; 1.0; 2.0; 18.0; 6.0; … (22 distinct) | Numeric normalization and unit validation required. 451 rows blank. |
| 15 | `Workload after` | Estimated workload after improvement, apparently Durasi after × Event Per Month; units likely minutes/month. | 3,080/3,531 (87.2%) | 1.5; 0.0; 2.0; 18.0; 6.0; … (54 distinct) | Numeric normalization and unit validation required. Likely post-improvement duration × frequency; validate formula and unit. 451 rows blank. |
| 16 | `Automation/Manual` | Implementation mode label: AO or Manual. Meaning of AO should be formally defined. | 3,237/3,531 (91.7%) | Manual; AO | 294 rows blank. |
| 17 | `FMC/Mobile` | Technology/platform scope (FMC, Mobile, or both). | 3,063/3,531 (86.7%) | Mobile; FMC; Mobile & FMC; FMC & Mobile | Normalize 'Mobile & FMC' and 'FMC & Mobile' to one canonical value. 468 rows blank. |
| 18 | `Team QC` | QC/assessment owner or reviewer assignment. | 3,281/3,531 (92.9%) | C - Jajang; D - Jajang; BCorp - Apriyanto; E - Jajang; A - Dwi; Tim FMC - Alfian; B - Dwi; B-Corp Apriyanto | Normalize B-Corp Apriyanto vs BCorp - Apriyanto. 250 rows blank. |
| 19 | `SOP Name` | Name of SOP/runbook/procedure associated with activity. | 2,861/3,531 (81.0%) | Restart Service AdServer; Cek Campaign Offdeck AdServer AdServer; Create User CMS AdServer; Cronjob Auto HK Agnosd; Restart Service Agnosd; … (1,642 distinct) | 670 rows blank. |
| 20 | `Status` | Current operational/data disposition status. Observed values are DONE and variants of Take Out. | 3,175/3,531 (89.9%) | DONE; Take Out; Takeout; Take out; take Out | Normalize variants: Take Out/Takeout/Take out/take Out. 356 rows blank. |
| 21 | `Status (Old)` | Previous status value retained for comparison/history. | 3,164/3,531 (89.6%) | DONE; Take Out; Takeout; Take out; take Out | Normalize variants: Take Out/Takeout/Take out/take Out. |
| 22 | `TYPE ACTIVITY2` | Consolidated activity grouping used for reporting (e.g., Alert & Incident, Service Request & Complaint Handling, Daily Activity, Audit, Change). | 3,237/3,531 (91.7%) | Alert & Incident; Service Request & Complaint Handling; Daily Activity; Audit; Change | 294 rows blank. |
| 23 | `Improvement Category` | Improvement disposition/category: Automation, As Is, or Dismantled. | 3,237/3,531 (91.7%) | Automation; As Is; Dismantled | 294 rows blank. |
| 24 | `Additional Notes` | Free-text notes explaining activity context, assessment or disposition. | 3,192/3,531 (90.4%) | As Is; No Activity; GUI Based; GUI based; Cron already exist; … (192 distinct) |  |
| 25 | `new additional note` | Additional/updated free-text note field; sparsely populated. | 189/3,531 (5.4%) | No Activity; Less Activity; Already automate; No Action |  |
| 26 | `Category Notes` | Assessment classification/decision note (e.g., Already Automation, Not Possible Automate, Dismantled, No Activity, To Be Automated, Not Yet Solution). | 3,230/3,531 (91.5%) | Already Automation; Not Possible Automate; Dismantled; No Activity; To Be Automated; Not Yet Solution; To be automated; Already automate | 301 rows blank. |
| 27 | `Tools` | Tool/system used to execute or support the activity (e.g., OS, GUI, AWS, Grafana). | 1,377/3,531 (39.0%) | OS; GUI - WEB; GUI - Desktop; GUI - Web Dashboard Internal; GUI - WEB Grafana ITOC; … (97 distinct) | 2,154 rows blank. |
| 28 | `Action by` | Execution/ownership level (observed L1, Part of L2, AION); definition requires confirmation. | 717/3,531 (20.3%) | L1; Part of L2; AION | Sparse; clarify whether this represents executor, support tier, or ownership. |
| 29 | `Category Action` | Action/automation pattern classification (e.g., Smart Healing, Self Service Request, Auto Monitoring, Health Check). | 139/3,531 (3.9%) | Self Service Request; Smart Healing; Service Request; Auto Monitoring; Health Check; Shellscript; show data | Sparse (139 rows); likely implementation/action subtype. |
| 30 | `Prerequisite` | Prerequisites/dependencies or prerequisite status; sparse and free-text. | 23/3,531 (0.7%) | As Is; need confirm; Splunk;   | Sparse free-text; normalize dependency records if used for workflow. |
| 31 | `New Improvement Category Fixed` | Revised/normalized improvement category field, with values Automation, As Is, To Be Automated, New Dismantled, Old Dismantled, and 0. Mapping/meaning of 0 must be clarified. | 3,270/3,531 (92.6%) | Automation; As Is; New Dismantled; 0; Old Dismantled; To Be Automated | Value 0 is unexplained; do not interpret as a category until confirmed. |
| 32 | `Confirmation Tower/L2` | Confirmation/validation field by Tower/L2. Empty across this snapshot. | 0/3,531 (0.0%) |  | Entire column is blank in this snapshot. |
| 33 | `Support Needed` | Support request/need field. Sparse; observed value Phase 1. | 14/3,531 (0.4%) | Phase 1 | Only 14 populated values; observed value is Phase 1, which may be misaligned with the field meaning. |
| 34 | `Phase` | Implementation/planning phase assignment. | 3,284/3,531 (93.0%) | Phase 1; Phase 2; Workaround; Ops Activity | 247 rows blank. |
| 35 | `Ops Activity` | Operational handling classification (Workaround, Ops Activity, Aion, Not Automate). | 3,237/3,531 (91.7%) | Workaround; Ops Activity; Aion; Not Automate | 294 rows blank. |
| 36 | `Tools Automation` | Tool/solution proposed or used for automation (e.g., Shell script, Grafana, AION, BMC, Not Automate). | 3,223/3,531 (91.3%) | Not Automate; Shell script; Shell Script; Grafana; AION; BMC; Jenkins; CICD | Normalize Shell script/Shell Script and other aliases. 308 rows blank. |
| 37 | `Module AO` | Automation module/system identifier or implementation note (e.g., Splunk done). Sparse; exact semantics need confirmation. | 9/3,531 (0.3%) | Splunk done; Splunk; Splunk, db done | Only 9 rows populated. |

## 3. Important field groups

### A. Identity and organization
- `DIV`, `DEPT`, `APPS`, `APP PRIORITY`, `CONCAT`, `ACTIVITY NAME`
- `CONCAT` is the current candidate for a row-level business identifier, but should be treated as a **snapshot-level candidate**, not a permanent key without validation.

### B. Activity classification
- `TYPE ACTIVITY` = source/original activity type.
- `TYPE ACTIVITY2` = normalized roll-up grouping for reporting.
- `Improvement Category`, `Category Notes`, and `New Improvement Category Fixed` represent different layers: disposition, assessment rationale, and revised/fixed classification. They must not be collapsed without an explicit mapping.

### C. Volume and workload
- `Number Activity`, `Durasi (Menit)`, `Event Per Month`, `Workload` form the baseline workload block.
- `Durasi after`, `Workload after` form the post-improvement estimate block.
- **Working hypothesis only:** `Workload ≈ Duration × Event Per Month`; likely minutes per month. Validate formulas, rounding, and what `Number Activity` contributes before using these metrics for benefits.

### D. Execution and automation
- `Automation/Manual` describes current execution mode (observed `AO`/`Manual`); define `AO` in a controlled glossary.
- `Tools`, `Action by`, `Category Action`, `Ops Activity`, `Tools Automation`, `Module AO` describe execution environment, responsible tier/action pattern, operational approach and solution/tool.
- Distinguish **current tool** (`Tools`) from **automation solution/tool** (`Tools Automation`) in dashboards and analysis.

### E. Evidence, ownership and lifecycle
- `Link IDP`, `Link Confluence`, `SOP Name` provide evidence/documentation links or references.
- `Team QC` identifies QC assignment in the snapshot.
- `Status`, `Status (Old)`, `Phase`, `Confirmation Tower/L2`, `Support Needed`, `Prerequisite` are status/workflow and dependency-related fields; some semantics remain unconfirmed.

## 4. Data quality observations from this snapshot

| Finding | Observed | Recommended treatment |
|---|---|---|
| Mixed types in duration/frequency | `Durasi (Menit)` includes values like `30 menit`; `Event Per Month` includes numeric strings/fractions | Parse to numeric canonical fields; preserve raw values separately; flag parse failures |
| Status spelling variants | `Take Out`, `Takeout`, `Take out`, `take Out` | Canonicalize to one value while preserving raw status |
| Activity type variants | `Monitoring`, `Monitoring and Alerting`, `Monitoring & Alerting` | Controlled taxonomy + mapping table |
| Platform variants | `Mobile & FMC`, `FMC & Mobile` | Canonicalize to `FMC + Mobile` |
| Team alias | `BCorp - Apriyanto`, `B-Corp Apriyanto` | Alias mapping |
| Automation-tool casing | `Shell script`, `Shell Script` | Canonical tool dictionary |
| Unclear category value | `New Improvement Category Fixed` has `0` in 203 rows | Confirm meaning; don't silently map to blank or a disposition |
| Empty validation field | `Confirmation Tower/L2` is blank for all rows | Confirm whether field is unused, not applicable, or missing collection |
| Potential field mismatch | `Support Needed` has 14 values, all `Phase 1` | Validate column alignment/semantics with data owner |
| Workload formulas | 3,080 rows have workload and after-workload values; 451 rows missing those related values | Recompute only after formula/unit validation; distinguish source value vs derived value |
| Identity | `CONCAT` unique across all rows in this snapshot | Test uniqueness and stability on future snapshots; consider surrogate `activity_id` in system |

## 5. Snapshot distributions worth preserving

### Organizational distribution
| DIV | Rows |
|---|---:|
| IT CFB | 1,849 |
| IT BDC | 1,661 |
| (blank) | 17 |
| IT BITE | 4 |

### APP PRIORITY
| Value | Rows |
|---|---:|
| Mission Critical | 1,430 |
| Business Important | 985 |
| Business Critical | 912 |
| Business Support | 144 |
| (blank) | 60 |

### TYPE ACTIVITY2
| Value | Rows |
|---|---:|
| Alert & Incident | 1,732 |
| Service Request & Complaint Handling | 1,190 |
| (blank) | 294 |
| Daily Activity | 193 |
| Audit | 71 |
| Change | 51 |

### Improvement Category
| Value | Rows |
|---|---:|
| Automation | 1,519 |
| As Is | 1,220 |
| Dismantled | 498 |
| (blank) | 294 |

### Category Notes
| Value | Rows |
|---|---:|
| Already Automation | 1,478 |
| Not Possible Automate | 850 |
| Dismantled | 456 |
| (blank) | 301 |
| No Activity | 203 |
| To Be Automated | 181 |
| Not Yet Solution | 58 |
| To be automated | 3 |
| Already automate | 1 |

## 6. Recommended canonical glossary / mapping (proposal, not source fact)

| Source field | Canonicalization proposal |
|---|---|
| Status | `DONE`; `TAKE_OUT` |
| TYPE ACTIVITY | Consolidate monitoring variants to `Monitoring & Alerting` |
| FMC/Mobile | `FMC`; `Mobile`; `FMC + Mobile` |
| Team QC | Alias-map team names to canonical owner ID |
| Tools Automation | Case-normalize tool names; keep `Not Automate` as a decision/status, not a tool |
| New Improvement Category Fixed | Define explicit enum; investigate `0`; preserve `New Dismantled` and `Old Dismantled` until mapping approved |
| Category Notes | Define enum and map casing variants; preserve `Not Yet Solution` as distinct pending decision |

## 7. How this updates the existing CoE knowledge

These are **dataset-specific operational knowledge**, not additions to vendor CoE benchmark claims:
- Assessment should use this dataset's activity, volume, duration, workload, current/post-improvement state, category, application priority, documentation and execution/tool fields.
- Candidate assessment inputs: `APP PRIORITY`, `TYPE ACTIVITY2`, `Durasi (Menit)`, `Event Per Month`, `Workload`, `Durasi after`, `Workload after`, `Category Notes`, `Improvement Category`, `Tools`, `Tools Automation`, `Link Confluence`, `SOP Name`, `Prerequisite`, `Support Needed`.
- Candidate dashboard dimensions: DIV, DEPT, APPS, APP PRIORITY, Team QC, TYPE ACTIVITY2, Improvement Category, Category Notes, Phase, Ops Activity, Tools Automation.
- For benefit measurement, keep baseline workload and after-workload separate. Do not equate a workload reduction with cash savings; report capacity/time reduction unless Finance validates actual spend impact.
- The existing CoE research remains a proposed research draft. This workbook adds operational schema context; it does not validate vendor formulas or establish WorkLens policy.

## 8. Questions requiring owner confirmation

1. What is the exact formula and unit for `Workload` and `Workload after`? Is `Number Activity` part of the calculation?
2. What does `AO` mean in `Automation/Manual`?
3. Is `CONCAT` stable across refreshes and safe as a unique activity identifier?
4. What does numeric `0` mean in `New Improvement Category Fixed`?
5. Why is `Support Needed` populated with `Phase 1`?
6. What is the intended definition of `Confirmation Tower/L2` and why is it blank?
7. What do `Action by`, `Category Action`, `Ops Activity`, `Module AO` mean operationally and who owns them?
8. Are duration/frequency values measured, estimated, or SME-provided? What period does `Event Per Month` represent?

## 9. Source and limitations

- This update is based on the workbook snapshot only; definitions inferred from column names and observed values are marked as interpretation/working hypotheses.
- No external research was used to define workbook fields.
- The workbook is preserved as the source of truth; this document is a derived knowledge artifact.
- Snapshot values may change in later revisions.