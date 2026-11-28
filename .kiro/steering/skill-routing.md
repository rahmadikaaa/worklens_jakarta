---
inclusion: always
---
# Skill routing

Project skills live in `.agents/skills/<name>/SKILL.md`. Before starting work that matches a row below, read that SKILL.md and follow it. Do this automatically; the user does not need to ask.

| Task context | Skill |
|---|---|
| Writing, fixing, reviewing or refactoring code, tests or config | `ponytail` |
| Choosing requirements or design decisions, starting or changing a spec, or when the user says "grill" | `grill-with-docs` (it applies `grilling` and `domain-modeling` together) |
| Adding, renaming or redefining a domain term or rule (Activity, Workflow, Stage, Status, Category Notes, Eligible Activities) | `domain-modeling` |
| The user asks to see, visualize, diagram or explain a flow or structure | `show-me` |
| Only when the user says "caveman" | `caveman` |

## Project conventions that override the skills

- ADRs go in `docs/DECISIONS/` (numbered `0004-slug.md`, next free number). Never create `docs/adr/`.
- Create `GLOSSARY.md` at the repo root only when `domain-modeling` resolves a first term. Do not create it otherwise.
- Locked decisions are in `docs/DECISIONS/` and in the spec being executed. Do not reopen them. If a request conflicts with one, say so before changing anything. Example: creating a Workflow writes no History row, and History tracks Stage and Status changes only.
- Do not create new skills, ADRs or docs unless the skill's own criteria are met.