# DevOps lens

Review how the repository is set up to build, test, ship and stay healthy. Check each area and record only what you can point to.

- **CI/CD**: pipelines and their triggers, the build and release flow, environments and promotion between them, deploy and rollback (is there a way back, is it tried?), caching, required checks on the default branch, failures that nobody sees.
- **Infrastructure as code**: how environments are described and created (scripts, containers, templates), drift risk between what is written and what runs, parity between development, CI and production, repeatable setup from a clean machine, and handling of secrets (where they are kept and injected, rotation) as a setup question.
- **Code quality tooling**: formatter, linter, type checks and pre-commit hooks exist, are configured, run the same locally and in CI, and CI enforces them (a check that can be skipped or that does not block a merge does not count).
- **Test setup**: test runners and how to run them, coverage reporting and whether it is used, test layers (unit, integration, end to end) and what is missing, handling of flaky tests (quarantine, retries, tracking), and CI duration (slow or serial jobs that could run in parallel or be cached).

## Evidence

- A present trait is shown by pointing to the workflow, script or config that creates it, as `file:line`, or a folder when it spans many files.
- An absent job or tool (no lint step, no coverage, no rollback) is shown by what you searched and did not find: the folders (workflow directories, scripts, the manifest's script list, config files) and keywords you checked, and the closest existing thing. Do not claim an absence from a single quick search, and do not claim one for something that may live outside the repository (say so as an assumption).
- Say what goes wrong or stays risky because of it. A preference for another tool is not a finding.

## Boundary with security

DevOps asks whether the setup exists and is sound; security asks whether it can be attacked. CI as an attack surface (unpinned actions, workflow permissions, untrusted pull request content with secrets, leaked secrets) belongs to the security lens: do not record it here. A missing or unreliable pipeline, tool or test setup belongs here.

## Severity

- **critical**: a setup flaw that already lets broken or unreviewed code ship, or makes a recovery impossible, for example a deploy with no way to roll back and no check before release.
- **high**: a gap likely to ship a defect or block a release, for example no CI on the default branch, tests that never run in CI, or a release step that cannot be repeated.
- **medium**: a gap that raises cost or risk over time but has a workaround, for example a linter that CI does not enforce, no coverage reporting, or environments that differ.
- **low**: a minor setup flaw with a limited reach, for example a slow job that could be cached or a missing pre-commit hook.
- **info**: an observation or a trade-off worth knowing that needs no change now.

Rank each finding by how likely it is to let a defect ship or to block a release, and by how much of the workflow it touches.
