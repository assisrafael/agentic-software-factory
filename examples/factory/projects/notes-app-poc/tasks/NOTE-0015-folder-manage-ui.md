---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0014]
---

# Folder rename, move and delete UI

## Goal
Folders can be renamed, moved to another parent and deleted from the tree.

## Details
Extend FolderTree (rename inline or via prompt, move via a parent picker or equivalent, delete with confirmation). Use the repository rules: no cycles, delete removes sub-folders and moves their notes to the root; the confirmation must say so.

## Acceptance criteria
- Component tests cover rename, move, rejected move into a descendant (error shown), and delete with confirmation, including notes ending up at the root.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
