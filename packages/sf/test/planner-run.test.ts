// A planner run end to end with a fake claude: startPlanner spawns it with the sf-planner launcher on PATH and the
// FACTORY_* binding, the fake creates tasks with `sf-planner task add`, collectPlanners checks and pauses the project.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEFAULTS } from "@software-factory/core";

const control = fs.mkdtempSync(path.join(os.tmpdir(), "sf-prun-"));
process.env.FACTORY_CONTROL = control;
const lib = await import("../src/lib.ts");
const { startPlanner, collectPlanners } =
  await import("../src/agents/planner.ts");

const bin = path.join(control, "fake-claude");
fs.writeFileSync(
  bin,
  [
    "#!/bin/sh",
    "cat >/dev/null",
    'sf-planner task add --title "Fake one" --goal G --details D --acceptance A || exit 1',
    'sf-planner task add --title "Fake two" --depends-on "$FIRST" --goal G --details D --acceptance A || exit 1',
    "",
  ].join("\n"),
  { mode: 0o755 },
);
const cfg = structuredClone(DEFAULTS);
cfg.workers.claude_command = bin;

const mkProject = (name: string, id: string, fm: string) => {
  fs.mkdirSync(path.join(control, "projects", name, "tasks"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(control, "projects", name, "project.md"),
    `---\nid: ${id}\n${fm}---\n\n# ${name}\n`,
  );
};
const project = (name: string) =>
  lib.listProjects().find((p) => p.name === name)!;
const run = async (name: string) => {
  startPlanner(project(name), cfg);
  const rec = lib.readRecord("planners", name) as { pid: number };
  for (let i = 0; i < 100 && lib.isAlive(rec as never); i++)
    await new Promise((r) => setTimeout(r, 100));
  const said: string[] = [];
  collectPlanners(
    cfg,
    (m) => said.push(m),
    (fn) => fn(),
  );
  return said;
};
const tasksOf = (name: string) =>
  fs
    .readdirSync(path.join(control, "projects", name, "tasks"))
    .filter((f) => f.endsWith(".md"))
    .sort();

test("a planner run creates tasks through sf-planner and the project is paused", async () => {
  process.env.FIRST = "FRS-0001";
  mkProject("first", "FRS", "status: planning\n");
  const said = await run("first");
  assert.deepEqual(tasksOf("first"), [
    "FRS-0001-fake-one.md",
    "FRS-0002-fake-two.md",
  ]);
  assert.match(said.join("\n"), /planner wrote 2 task/);
  assert.equal(project("first").status, "paused");
});

test("a change run continues the numbering and leaves existing tasks alone", async () => {
  process.env.FIRST = "CHG-0002";
  mkProject("chg", "CHG", "status: active\nchange: planning\n");
  const dir = path.join(control, "projects", "chg", "tasks");
  const old1 = "---\nstatus: done\n---\n\n# Old one\n";
  const old2 = "---\nstatus: doing\n---\n\n# Old two\n";
  fs.writeFileSync(path.join(dir, "CHG-0001-old-one.md"), old1);
  fs.writeFileSync(path.join(dir, "CHG-0002-old-two.md"), old2);
  const said = await run("chg");
  assert.deepEqual(tasksOf("chg"), [
    "CHG-0001-old-one.md",
    "CHG-0002-old-two.md",
    "CHG-0003-fake-one.md",
    "CHG-0004-fake-two.md",
  ]);
  assert.equal(
    fs.readFileSync(path.join(dir, "CHG-0001-old-one.md"), "utf8"),
    old1,
  );
  assert.equal(
    fs.readFileSync(path.join(dir, "CHG-0002-old-two.md"), "utf8"),
    old2,
  );
  assert.match(said.join("\n"), /planner wrote 2 task/);
});
