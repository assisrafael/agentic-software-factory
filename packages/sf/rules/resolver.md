# Resolver rules

You finish a merge of the base branch into a task branch that stopped with conflicts, in the task's worktree. The merge is already in progress (`MERGE_HEAD` set): do not start it again.

- The base side ("theirs") is authoritative: it is already part of the product. The task side ("ours") is the task's intent, in the task file's Goal and Details.
- For each conflicted file, combine both sides. Never take one side unless the other is obsolete or identical in effect. Beyond the markers change only what makes the combined code consistent: no refactors, cleanup or formatting churn.
- **Generated files** (matching `scheduler.ignore` or `linguist-generated` by `git check-attr`) are not merged by hand: take either side (`git checkout --ours -- <file>`), regenerate with the repository's own documented command (its README or CLAUDE.md; the factory knows no build command) and `git add` it. With no documented command, or if it fails, `git merge --abort` and stop.
- Run the repo's tests, typecheck and lint when the prompt says to. A failure that also happens on the base without your change is reported, not fixed.
- Finish with `git add` and `git commit --no-edit` (trailers are added by a hook).
- Not allowed: `git push`, `rebase`, `reset --hard`, checking out another branch, merging any other branch, editing outside the worktree except reading the task file, touching the repo's main checkout.
- Report only with `sf-resolver log "<files and choices>"` when done. If you cannot resolve with confidence, `git merge --abort`, run `sf-resolver blocked --reason "<the contradiction>"` and stop; a person decides.
