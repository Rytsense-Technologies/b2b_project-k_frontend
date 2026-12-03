---
type: Flow
title: "Bulk student import: rules of one batch"
description: "What every batch of up to 100 students goes through: row rules, pending activation, invites."
tags: [flow, students, import]
status: stable
sources:
  - resource: "b2b_projectk/app/services/student_import.py"
  - resource: "b2b_projectk/app/api/v1/users.py"
  - resource: "src/components/shared/BulkImport.jsx"
generated:
  by: claude-opus-5-5/okf-builder
  at: "2026-10-14T12:00:00+05:30"
---
The portal's only student import is the bulk import (not released) screen (Excel or CSV, up to 5,000 rows a file). It checks the whole file, then sends batches through the code below. This page holds the rules of one batch.

# Rules of a batch
- `POST /bulk-import/students/batch` calls the code of `POST /users/bulk-import` (`dry_run=false`): 1 to 100 rows, Super Admin or College Admin with `users.write`; a College Admin always imports into their own college.
- Columns: first name, last name, email, department (required); mobile, programme, semester (optional). The older header names (`first_name`, `phone_number`, "Mobile", "Programme", "Sem") still work.
- Per-row errors, numbered by **spreadsheet line** (header = line 1, blank lines counted): required fields, name characters, email format, duplicate in file, existing account, 10-digit Indian mobile (+91/0 stripped), department / programme / semester matched by name or code in the college, semester requires programme, seat cap.
- Valid rows are created as **Pending activation** and invited ([account activation](/flows/account-activation.md)); the others can be downloaded as "Rows to fix". Year of study is derived from the semester.
