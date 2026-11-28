# WorkLens project context

Short context for every session. `AGENTS.md` is the rulebook. Approved decisions in `docs/DECISIONS/` override anything here. Do not copy rules from other files into this one.

- **Scope:** WorkLens only. No AutoRunner V2 code, dependencies or shared infrastructure.
- **Phase:** Phase 2 design is complete. Phase 3 has not started and needs owner approval (G9). Do not implement application features without an approved plan (G1).
- **Source data:** the workbook is immutable and git-ignored. Do not read its values without G10 approval. Do not move, copy or re-save it.
- **Calculations:** no workload formula or business definition is implemented without an approved definition (calculation gate in `AGENTS.md`).
- **Roles:** the Human Controller approves and decides. `worklens-executor` implements inside an approved allow-list. `worklens-verifier` reviews and verifies in a separate session. Details: `docs/DEVELOPMENT_AGENT_HARNESS.md`.
- **Workflows:** Kiro workflows run only when the user asks for one.
- **Git:** no commit, push, merge or deploy without explicit authorization (G5, G6).
- **Status:** record capability changes in `docs/IMPLEMENTATION_STATUS.md`. Label each item Confirmed, Proposed, Unresolved, Implemented or Deferred.
