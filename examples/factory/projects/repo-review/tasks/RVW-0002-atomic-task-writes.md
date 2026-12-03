---
status: todo
repo: .
depends_on: []
touches: [packages/core/src/tasks/, packages/sf/src/lib.ts, packages/sf/src/projects.ts, packages/sf/src/dispatch.ts, packages/core/test/, packages/sf/test/, packages/sf/README.md]
---

# One write module for task files: atomic, queued, single writer

## Goal
Every change to a task file goes through one module that writes atomically and serializes writers, so the dispatcher, the CLI commands and the views never see a truncated file and writers do not drop each other's lines.

## Details
Review finding: `setFields` and `appendLog` in `packages/core/src/tasks/frontmatter.ts` read the whole file, change it and `writeFileSync` it back (truncate, then write). A reader in between sees an empty or partial file, and two writers in the same second overwrite each other (out-of-order Log timestamps in the task files are the symptom). This is step 1 of three (journal: RVW-0014, agents switch to it: RVW-0015); the module's API is what the later steps plug into, so call sites must not write task files any other way.

- **One module:** a single entry point, for example `updateTask(file, change)`, where `change` is a function or a list of operations (set field, append Log line, replace a section). Every existing call site of `setFields`, `appendLog` and direct task-file writes in `packages/sf/src` uses it. A test or a lint rule (a grep in a test) fails when `writeFileSync` is applied to a task path elsewhere.
- **Atomic write:** write to a temporary file in the same folder and `rename` over the target; keep the file's mode, field order and comments as today.
- **In-process queue:** changes to the same file run one after another (a per-file promise chain or mutex), so concurrent async handlers in the dispatcher do not interleave.
- **Writer lease for other processes:** the running dispatcher holds `.dispatcher/writer.lock` (pid and start time). A CLI command (`task done`, `project pause`, `resolve`, ...) that runs while the dispatcher is up asks for the write through the lock owner's path (simplest: take the lock briefly, retry for a few seconds); while the dispatcher is stopped, the command takes the lock itself. A lock whose pid is dead is stale and is taken over.
- **People editing by hand:** read the file's mtime and size before the change and check them again just before the rename; when they differ, redo the read-modify-write (up to 3 times), then fail with a clear message.

## Acceptance criteria
- A test with two interleaved writers (one `setFields`, one `appendLog`, forced to interleave) ends with both changes present, in-process and across two processes.
- A reader polling during a stream of writes never sees an empty or partial file.
- A stale lock (dead pid) is taken over; a live lock makes a second writer wait and then succeed or time out with a clear error.
- No task file is written outside the module (checked by a test).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
