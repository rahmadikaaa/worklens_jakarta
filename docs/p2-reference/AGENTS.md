# AGENTS.md — WorkLens

Repository rulebook for coding agents and human contributors. Read this before changing anything.

Approved decisions in `docs/DECISIONS/` take precedence over any summary here. If a summary and a decision conflict, stop and ask the Human Controller.

## Status

- Phase: **Phase 2 (design) complete. Phase 3 (ingestion) not started.** Starting Phase 3 needs owner approval (gate G9).
- Approved so far: stack Option A (`docs/DECISIONS/0005`) and gate decisions GT-1 to GT-5 (`docs/DECISIONS/0007`).
- Application code: none in this repository. Capability changes are recorded in `docs/IMPLEMENTATION_STATUS.md`.

## Scope

- This repository is **WorkLens only** (Workforce & Automation Intelligence).
- **AutoRunner V2 is out of scope.** Do not add its dependencies, requirements or shared infrastructure.
- Shared foundation modules are built only when WorkLens needs them. The module plan is in `docs/ARCHITECTURE.md`.

## Legacy rule

The previous WorkLens repository (`C:\Users\rahma\OneDrive\Documents\worklens\`) and related folders are LEGACY.

- Read-only reference for requirements and history. Never modify them.
- Never copy code, schemas, migrations, ingestion pipelines, calculation logic, or derived results.
- Never treat legacy derived metrics or the old `Daily Activity` sheet assumptions as business data.
- Reuse of any legacy artifact requires explicit user approval recorded in `docs/DECISIONS/`.

## Data integrity (mandatory)

1. Source workbooks are immutable. Never edit, re-save, or "clean" them.
2. Raw records are preserved exactly as read.
3. Every record is traceable to workbook (identity + hash), sheet, and source row number.
4. Invalid or incomplete records stay inspectable. Validation never silently deletes.
5. Source values and derived values are stored separately and labeled as such.
6. Every derived metric has an explicit formula, version, and provenance.
7. No business calculation without an approved definition (see below).
8. Reprocessing is idempotent. It must not silently duplicate records.
9. Never invent missing values. Never silently substitute another sheet.

Workbook location: the file is read from the configured path `WORKLENS_SOURCE_FILE`. It stays where it is and is never moved, renamed or copied (`docs/DECISIONS/0007`, GT-4). Workbooks are git-ignored.

## Calculation gate

No workload calculation (including `Duration × Event Per Month`) may be implemented until the user approves: definition, source fields, unit, formula, missing/invalid handling, aggregation rules, versioning, and acceptance criteria. Record approval in `docs/DECISIONS/`.

## Architecture rules

- Shared modules hold only genuinely reusable capability. WorkLens business logic stays in WorkLens modules.
- Explicit contracts between modules. No generic framework beyond actual requirements.
- No placeholder code that pretends to work. Unbuilt means absent or clearly marked "not implemented".
- No new dependency without a written justification. Approved libraries are listed in `docs/DECISIONS/0005`; anything else needs gate G3.

## AI policy

- AI goes through the AI Provider Adapter only; provider-independent.
- AI never replaces deterministic rules. AI outputs that affect decisions must be traceable and reviewable.
- No autonomous business decisions without explicit approval.

## Engineering standards

Strong typing and schema validation; automated tests; config via environment variables; no secrets in code or logs; structured logging; migration discipline; API documentation; reproducible local setup.

The stack is Python 3.12, FastAPI, Next.js, PostgreSQL (`docs/DECISIONS/0005`, `0007`). Version pins and exact commands are decided in the Phase 3 plan (GT-6). Do not invent commands before then.

## Global agent workflow

### Simplicity first

Before proposing a design, recommending infrastructure, or changing code, load and follow the `ponytail` skill (`.agents/skills/ponytail/`).

### Stay in scope

Read a file before planning changes to it. Do not add features or changes nobody asked for.

### Keep it simple

Use the `caveman` skill (`.agents/skills/caveman/`) to minimize unnecessary complexity, scope expansion, and verbose communication.

### Verify before done

A change is done only when it is verified where it runs:

1. Run lint and type checks where they apply. `npm run lint` applies to frontend code. Backend lint, type and test commands are defined in the Phase 3 plan.
2. Check every "done means" criterion of the task against the running or deployed app, where applicable.
3. Run the relevant tests and other verification commands required by the project or task.
4. If a check fails, fix the cause and run all applicable checks again.
5. Report unavailable or inapplicable checks explicitly. Never invent results or create unnecessary scripts solely to satisfy a check.

### Report in Show Me style

When done, read `.agents/skills/show-me/SKILL.md` and follow it.

Show what changed, then every check you ran with its command and result. Use appropriate visual explanations, diagrams, component flows, or comparisons where they materially help explain the result. Keep the report concise and evidence-based.

## Development agent harness

Coding agents follow `docs/DEVELOPMENT_AGENT_HARNESS.md`. It defines roles, task tiers T0–T3, gates G1–G10, evidence requirements and reviewer policy. Its rules are not repeated here. Agent roles are defined in `.kiro/agents/worklens-executor.md` (implementation) and `.kiro/agents/worklens-verifier.md` (review, testing and verification). The Human Controller is the final authority for approvals and decisions.

Points that always apply:

- **Evidence:** task evidence stays local in `.agents/tasks/` (git-ignored). Approved summaries go into `docs/IMPLEMENTATION_STATUS.md`.
- **Independence:** review, testing and verification run in a session separate from implementation. T2 and T3 tasks require the manual two-session workflow.
- **Honest tests:** report a test as passed only with its command, exit code and output. Report failures as failures. Never skip, delete or weaken a test without G1 approval.
- **Real source values:** agents read real source values only under gate G10. The default is no access.

## Documentation rules

Every doc item is labeled one of: **Confirmed**, **Proposed**, **Unresolved**, **Implemented**, **Deferred**. Never describe a proposal as implemented. Update `docs/IMPLEMENTATION_STATUS.md` with every change in capability.

## Approval gates

Stop and wait for explicit user approval before: starting a new roadmap phase, choosing the authoritative source workbook, approving any metric definition, adopting the final stack, selecting hosting, provisioning or touching any database, or reusing any legacy artifact.

Approvals already recorded: stack adoption and GT-1 to GT-5 (`docs/DECISIONS/0007`). Gate numbers G1–G10 are defined in `docs/DEVELOPMENT_AGENT_HARNESS.md` §5.
