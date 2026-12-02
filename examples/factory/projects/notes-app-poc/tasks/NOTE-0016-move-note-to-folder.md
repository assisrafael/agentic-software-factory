---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0015, NOTE-0012]
---

# Move a note to a folder

## Goal
The user can choose which folder (or root) the selected note lives in.

## Details
Add a folder selector to the note editor (or toolbar) that updates the note's `folderId`. The note list filter updates accordingly.

## Acceptance criteria
- Component tests cover changing a note's folder and the note disappearing from the previous folder's filtered list and appearing in the new one.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
