---
type: Access Rule
title: "Unique institution and academic codes"
description: "Human codes (not UUIDs) identify universities, colleges, and optionally departments / programmes / subjects."
tags: [rule, identity]
status: stable
sources:
  - resource: "src/lib/validation/fields.js"
  - resource: "src/lib/validation/schemas/universities.js"
  - resource: "src/lib/validation/schemas/colleges.js"
generated:
  by: cursor-agent
  at: "2026-11-02"
---
# Rule
`FIELD_RULES.code`: 2–32 characters, `A–Z 0–9 _ -`, stored uppercase. Used as the unique **code** on create.

| Record | Code | After create |
|---|---|---|
| University | next `UNI-####` (form shows Assigned on save; create omits `code`, API allocates) | **immutable** (`AssignedCodeField` disabled) |
| College (`tenants.code`) | next `COL-####` | **immutable** |
| Department | next `DEP-####` | **immutable** |
| Programme | next `PRG-####` | **immutable** |
| Subject | official university code (e.g. `MA3151`) typed on create, or blank → next `SUB-####` | **editable** — D-25. One code per programme (409 otherwise); the same code may exist in other programmes and colleges. No credits/elective/regulation fields in Phase 1. |

Create UIs use `AssignedCodeField` (shows **Assigned on save** — never a guessed `SUB-0001`) + `src/lib/ids/uniqueSeries.js`. The API still accepts a blank/taken value and issues the next free series ID zero-padded to 4 digits. Legacy short codes (`UNI-001`, `CSE`) stay as stored; only new rows get series IDs (D-09 forward-only — no historical remigration).

A rare allocation failure is 409 ("could not allocate…"); otherwise unique conflicts on university/college codes are handled by allocation, not a typed-code fight.

**Names (D-46..D-51, D-60).** University, college, department, programme, subject and chapter names follow one rule set, in the form (`src/lib/validation/names.js`) and the API (`app/utils/entity_names.py`), tested on one case list (`nameCases.json` = `tests/name_cases.json`): letters of any script, spaces and `. , ' & ( ) -`; programmes also digits; subjects and chapters also digits and `: / + #`; at least 2 letters, mostly letters and digits; starts with a letter, digit or "("; no clump of symbols except `++` (C++) and a closing `) . , :`; balanced brackets; a word mixing letters and digits holds at most 4 digits, so course codes pass ("CS8251 Programming in C", "EE3401"; not "hbfe6458475"). Institution and department names take no digits: a PIN belongs in the address. The video upload checks a typed chapter title the same way. The message shows on the name field. An edit checks the name only when it changed, so records saved earlier stay editable. University and college names are still capitalised (D-19).

People sign in with **email**, not a student/staff code. Do not invent a second ID scheme (roll number, employee ID, QR) unless the owner asks. Seat cap is not an ID.

# Related
[College provisioning](/flows/college-provisioning.md) · [Academic structure](/flows/academic-structure-setup.md)
