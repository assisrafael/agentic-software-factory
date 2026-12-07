import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.FACTORY_CONTROL = fs.mkdtempSync(
  path.join(os.tmpdir(), "sf-ci-heal-others-"),
);
const bin = fs.mkdtempSync(path.join(os.tmpdir(), "sf-fake-gh-"));
const rollup = (id: number) => [
  {
    name: "checks",
    conclusion: "FAILURE",
    detailsUrl: `https://github.com/o/r/actions/runs/${id}/job/1`,
  },
];
const prs = [
  {
    number: 11,
    isCrossRepository: true,
    author: { login: "outsider" },
    headRefName: "task/fake",
    statusCheckRollup: rollup(111),
  },
  {
    number: 12,
    isCrossRepository: false,
    author: { login: "bot" },
    headRefName: "task/other",
    statusCheckRollup: rollup(112),
  },
];
const log =
  "checks\tRun\t2026-12-05T10:00:00.0000000Z not ok 3 - same test\nchecks\tRun\t2026-12-05T10:00:00.0000000Z     at test/a.test.ts:1:1\n";
fs.writeFileSync(path.join(bin, "log.txt"), log);
fs.writeFileSync(path.join(bin, "prs.json"), JSON.stringify(prs));
fs.writeFileSync(
  path.join(bin, "gh"),
  `#!/bin/sh
case "$*" in
  "pr list"*) cat ${bin}/prs.json;;
  "run view 111 --log-failed"|"run view 112 --log-failed") cat ${bin}/log.txt;;
  "pr diff"*) echo src/x.ts;;
  *) exit 1;;
esac
`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}:${process.env.PATH}`;
const { readEvidence } = await import("../src/ci-heal.ts");
const cfg: any = { git: { branch_prefix: "task/" }, feedback: { authors: [] } };
const failed: any = [{ name: "checks", workflow: "ci", runId: "" }];

test("a fork PR with the same failing signature is ignored", async () => {
  fs.writeFileSync(path.join(bin, "prs.json"), JSON.stringify([prs[0]]));
  const ev = await readEvidence(process.cwd(), "5", "main", failed, cfg);
  assert.deepEqual(ev.others, []);
});

test("a same-repo task branch still counts", async () => {
  fs.writeFileSync(path.join(bin, "prs.json"), JSON.stringify(prs));
  const ev = await readEvidence(process.cwd(), "5", "main", failed, cfg);
  assert.deepEqual(
    ev.others.map((o) => o.pr),
    ["#12"],
  );
});

test("a same-repo PR off the task prefix counts only for a trusted author", async () => {
  const p = [
    { ...prs[1], headRefName: "feature/x", author: { login: "stranger" } },
  ];
  fs.writeFileSync(path.join(bin, "prs.json"), JSON.stringify(p));
  assert.deepEqual(
    (await readEvidence(process.cwd(), "5", "main", failed, cfg)).others,
    [],
  );
  cfg.feedback.authors = ["stranger"];
  assert.equal(
    (await readEvidence(process.cwd(), "5", "main", failed, cfg)).others.length,
    1,
  );
});
