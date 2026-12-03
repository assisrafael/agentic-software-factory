// `sf-planner task add` and the core `validateNewTask`: what is written, what is refused, and that the
// planner is bound to its own project.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addTask, validateNewTask, listProjects } from "@software-factory/core";
import type { NewTaskInput } from "@software-factory/core";
import { runPlannerCli } from "../src/planner-cli.ts";

const control = fs.mkdtempSync(path.join(os.tmpdir(), "sf-pcli-"));
const ctx = { control };
const mkProject = (name: string, id: string) => {
  fs.mkdirSync(path.join(control, "projects", name, "tasks"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(control, "projects", name, "project.md"),
    `---\nid: ${id}\nstatus: planning\n---\n\n# ${name}\n`,
  );
};
mkProject("alpha", "ALP");
mkProject("beta", "BET");
const tasksOf = (p: string) =>
  fs
    .readdirSync(path.join(control, "projects", p, "tasks"))
    .filter((f) => f.endsWith(".md"))
    .sort();
const journal = path.join(control, "j.jsonl");

const input = (o: Partial<NewTaskInput> = {}): NewTaskInput => ({
  title: "Add the thing",
  repo: ".",
  goal: "G",
  details: "D",
  acceptance: "A",
  ...o,
});
const cli = (argv: string[], stdin = "", project = "alpha") =>
  runPlannerCli(argv, {
    env: {
      FACTORY_TASK: project,
      FACTORY_ROLE: "planner",
      FACTORY_RUN: "r1",
      FACTORY_JOURNAL: journal,
      FACTORY_CONTROL: control,
    },
    stdin: () => stdin,
  });
const flags = (o: Record<string, string> = {}) =>
  Object.entries({
    title: "Do it",
    goal: "G",
    details: "D",
    acceptance: "A",
    ...o,
  }).flatMap(([k, v]) => [`--${k}`, v]);

test("a valid task is written with the next number, status todo and the three sections", () => {
  let r = cli([
    "task",
    "add",
    ...flags({ title: "First task", repo: ".", touches: "a.ts,b/" }),
  ]);
  assert.equal(r.code, 0, r.out);
  r = cli([
    "task",
    "add",
    ...flags({ title: "Second: with *odd* chars!", "depends-on": "ALP-0001" }),
  ]);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(tasksOf("alpha"), [
    "ALP-0001-first-task.md",
    "ALP-0002-second-with-odd-chars.md",
  ]);
  const text = fs.readFileSync(
    path.join(
      control,
      "projects/alpha/tasks/ALP-0002-second-with-odd-chars.md",
    ),
    "utf8",
  );
  assert.match(
    text,
    /^---\nstatus: todo\ndepends_on: \[ALP-0001\]\n---\n\n# Second: with \*odd\* chars!\n\n## Goal\nG\n\n## Details\nD\n\n## Acceptance criteria\nA\n$/,
  );
  assert.match(
    fs.readFileSync(
      path.join(control, "projects/alpha/tasks/ALP-0001-first-task.md"),
      "utf8",
    ),
    /repo: \.\ndepends_on: \[\]\ntouches: \[a\.ts, b\/\]/,
  );
  assert.match(
    fs.readFileSync(journal, "utf8"),
    /added task ALP-0002-second-with-odd-chars/,
  );
});

test("--body - reads the sections from stdin; a human task takes assignee and check", () => {
  const body =
    "## Goal\nG2\n\n## Details\n1. do\n2. done\n\n## Acceptance criteria\nA2\n";
  const r = cli(
    [
      "task",
      "add",
      "--title",
      "Enable pages",
      "--assignee",
      "human",
      "--check",
      "gh api x",
      "--body",
      "-",
    ],
    body,
  );
  assert.equal(r.code, 0, r.out);
  const f = tasksOf("alpha").find((x) => x.includes("enable-pages"))!;
  const text = fs.readFileSync(
    path.join(control, "projects/alpha/tasks", f),
    "utf8",
  );
  assert.match(text, /assignee: human\ndepends_on: \[\]\ncheck: gh api x/);
  assert.match(text, /## Details\n1\. do\n2\. done\n/);
});

test("numbering continues from the highest number (a change run) and nothing existing is touched", () => {
  const dir = path.join(control, "projects/alpha/tasks");
  const before = Object.fromEntries(
    tasksOf("alpha").map((f) => [
      f,
      fs.readFileSync(path.join(dir, f), "utf8"),
    ]),
  );
  const next =
    Math.max(...tasksOf("alpha").map((f) => Number(f.slice(4, 8)))) + 1;
  assert.equal(
    cli(["task", "add", ...flags({ title: "Change work" })]).code,
    0,
  );
  assert.ok(
    tasksOf("alpha").includes(
      `ALP-${String(next).padStart(4, "0")}-change-work.md`,
    ),
  );
  for (const [f, t] of Object.entries(before))
    assert.equal(fs.readFileSync(path.join(dir, f), "utf8"), t);
});

const refused = (label: string, argv: string[], re: RegExp, stdin = "") =>
  test(`refused: ${label}`, () => {
    const before = tasksOf("alpha");
    const r = cli(argv, stdin);
    assert.equal(r.code, 2);
    assert.match(r.out, re);
    assert.deepEqual(tasksOf("alpha"), before);
  });
refused(
  "unknown depends_on",
  ["task", "add", ...flags({ "depends-on": "ALP-0099" })],
  /not a task of this project/,
);
refused(
  "absolute repo",
  ["task", "add", ...flags({ repo: "/etc" })],
  /never a path/,
);
refused(
  "repo with a slash",
  ["task", "add", ...flags({ repo: "a/b" })],
  /folder name/,
);
refused(
  "empty section",
  ["task", "add", ...flags({ details: "  " })],
  /Details is empty/,
);
refused(
  "missing section",
  ["task", "add", "--title", "x", "--goal", "g"],
  /Details is empty/,
);
refused(
  "forbidden section in text",
  ["task", "add", ...flags({ details: "x\n## Result\ny" })],
  /"## Log", "## Result" or "## Review"/,
);
refused(
  "unknown flag (status)",
  ["task", "add", ...flags(), "--status", "done"],
  /not a flag/,
);
refused("verb that edits", ["task", "edit"], /can only "task add"/);
refused("verb that deletes", ["task", "delete"], /can only "task add"/);
refused(
  "check without human",
  ["task", "add", ...flags({ check: "true" })],
  /only for human tasks/,
);
refused(
  "human with repo",
  ["task", "add", ...flags({ assignee: "human", repo: "." })],
  /no repo/,
);
refused(
  "text before the first section",
  ["task", "add", "--title", "t", "--body", "-"],
  /before the first section/,
  "oops\n## Goal\nG\n",
);

test("status other than todo, bad project name and cycles are refused by the core", () => {
  const p = listProjects(ctx).find((x) => x.name === "beta")!;
  const bad = validateNewTask(ctx, p, input({ status: "done" }));
  assert.ok(!bad.ok && /always "todo"/.test(bad.error));
  for (const name of ["../alpha", "a/b", "..", "/tmp", "nope"]) {
    const r = addTask(ctx, name, input());
    assert.ok(!r.ok, name);
  }
  // an existing task already waits for BET-0001: the new BET-0001 may not depend on it
  fs.writeFileSync(
    path.join(control, "projects/beta/tasks/BET-0000-early.md"),
    "---\nstatus: todo\ndepends_on: [BET-0001-loop]\n---\n\n# early\n",
  );
  const cyc = addTask(
    ctx,
    "beta",
    input({ title: "Loop", depends_on: ["BET-0000-early"] }),
  );
  assert.ok(!cyc.ok && /cycle/.test(cyc.error), JSON.stringify(cyc));
  assert.deepEqual(tasksOf("beta"), ["BET-0000-early.md"]);
  // another project's task by full name is fine
  assert.ok(
    addTask(
      ctx,
      "beta",
      input({ title: "Cross", depends_on: ["ALP-0001-first-task"] }),
    ).ok,
  );
});

test("the CLI needs the planner binding and ignores a project argument", () => {
  const r = runPlannerCli(["task", "add", ...flags()], {
    env: {},
    stdin: () => "",
  });
  assert.equal(r.code, 2);
  const w = runPlannerCli(["task", "add", ...flags()], {
    env: {
      FACTORY_TASK: "alpha",
      FACTORY_ROLE: "builder",
      FACTORY_RUN: "r",
      FACTORY_JOURNAL: journal,
      FACTORY_CONTROL: control,
    },
    stdin: () => "",
  });
  assert.match(w.out, /not a planner/);
  const before = tasksOf("beta");
  const ok = cli(["task", "add", ...flags(), "--project", "beta"]);
  assert.equal(ok.code, 0);
  assert.match(ok.out, /--project ignored/);
  assert.deepEqual(tasksOf("beta"), before);
});

test("log goes to the journal through the shared CLI", () => {
  assert.equal(cli(["log", "planning", "started"]).code, 0);
  assert.match(fs.readFileSync(journal, "utf8"), /"text":"planning started"/);
});

test("files the CLI wrote pass the dispatcher backstop (name and status)", async () => {
  process.env.FACTORY_CONTROL = control;
  const { badTaskFiles } = await import("../src/agents/planner.ts");
  const p = { id: "ALP" } as never;
  assert.deepEqual(
    badTaskFiles(p, tasksOf("alpha"), () => "todo"),
    [],
  );
});

test("more than one section read from stdin is refused", () => {
  const r = cli(
    [
      "task",
      "add",
      "--title",
      "T",
      "--goal",
      "-",
      "--details",
      "-",
      "--acceptance",
      "A",
    ],
    "x",
  );
  assert.notEqual(r.code, 0);
  assert.match(r.out, /only one of/);
});
