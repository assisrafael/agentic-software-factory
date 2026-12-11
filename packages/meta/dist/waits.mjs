// packages/meta/src/commands/waits.ts
import { fileURLToPath } from "node:url";
import path3 from "node:path";

// packages/meta/src/data/factory/events.ts
import fs from "node:fs";
import path from "node:path";
var eventsFile = (factory) => path.join(factory, ".dispatcher", "events.jsonl");
var isEvent = (v) => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const o = v;
  return typeof o.t === "number" && Number.isFinite(o.t) && typeof o.type === "string";
};
function parseEvents(text) {
  const events = [];
  let malformed = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line);
      if (isEvent(v)) events.push(v);
      else malformed++;
    } catch {
      malformed++;
    }
  }
  return { events, malformed };
}
function readEvents(factory) {
  const file = eventsFile(factory);
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    const code = e.code;
    const why = code === "ENOENT" ? "file not found" : `cannot read: ${e.message}`;
    return { events: [], malformed: 0, reason: `${file}: ${why}` };
  }
  return { ...parseEvents(text), reason: null };
}

// packages/meta/src/report/types.ts
function unavailable(name, reason, unit) {
  return unit === void 0 ? { name, value: null, unavailable: reason } : { name, value: null, unit, unavailable: reason };
}
function isUnavailable(m) {
  return m.value === null;
}
function reasonOf(m) {
  return m.unavailable ?? "no reason given";
}
function unavailableMetrics(r) {
  const out = [];
  for (const s of r.sections)
    for (const m of s.metrics ?? []) if (isUnavailable(m)) out.push({ section: s.title, metric: m });
  return out;
}

// packages/meta/src/waits/compute.ts
var num = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
var secs = (ms) => Math.round(ms) / 1e3;
var hhmmss = (t) => new Date(t).toISOString().slice(0, 19).replace("T", " ");
function cmdsOf(events) {
  const out = [];
  for (const e of events) {
    if (e.type !== "cmd") continue;
    const ms = num(e.ms);
    const start = num(e.start);
    if (ms === null || start === null || typeof e.kind !== "string") continue;
    out.push({
      task: typeof e.task === "string" && e.task ? e.task : null,
      kind: e.kind,
      start,
      ms,
      ok: e.ok !== false,
      pass: num(e.pass)
    });
  }
  return out;
}
function passesOf(events) {
  const out = [];
  for (const e of events) {
    if (e.type !== "pass") continue;
    const id = num(e.pass);
    const start = num(e.start);
    const end = num(e.end);
    if (id === null || start === null || end === null) continue;
    out.push({
      id,
      start,
      end,
      ms: num(e.ms) ?? end - start,
      slotsFree: num(e.slots_free),
      slotsMax: num(e.slots_max),
      beatGap: num(e.max_beat_gap_ms) ?? 0,
      eligible: num(e.eligible),
      eligibleTasks: Array.isArray(e.eligible_tasks) ? e.eligible_tasks.filter((x) => typeof x === "string") : []
    });
  }
  return out;
}
var overlap = (c, from, to) => Math.max(0, Math.min(c.start + c.ms, to) - Math.max(c.start, from));
function waitsOf(passes, cmds) {
  const out = [];
  for (const p of passes) {
    const inPass = cmds.filter((c) => c.pass === p.id);
    const first = /* @__PURE__ */ new Map();
    for (const c of inPass) if (c.task && (first.get(c.task) ?? Infinity) > c.start) first.set(c.task, c.start);
    for (const [task, at] of first) {
      let behindOthers = 0;
      let behindShared = 0;
      let worst = null;
      for (const c of inPass) {
        if (c.task === task) continue;
        const o = overlap(c, p.start, at);
        if (c.task === null) behindShared += o;
        else {
          behindOthers += o;
          if (o > 0 && (!worst || o > overlap(worst, p.start, at))) worst = c;
        }
      }
      out.push({ pass: p, task, behindOthers, behindShared, worst });
    }
  }
  return out;
}
var STARTED = /^(builder|scout|review|resolver|planner|auditor)_started$/;
var FINISHED = /^(builder|scout|reviewer|resolver|planner|auditor|worker)_finished$/;
var STOPPED_MS = 10 * 6e4;
var qualifies = (p) => (p.eligible ?? 0) > 0 && (p.slotsFree ?? 0) > 0;
function handoffsOf(events, passes) {
  const sorted = [...passes].sort((a, b) => a.start - b.start);
  const first = sorted[0]?.start ?? Infinity;
  const starts = events.filter((e) => STARTED.test(e.type)).sort((a, b) => a.t - b.t);
  const out = [];
  let leftOut = 0;
  for (const f of events.filter((e) => FINISHED.test(e.type))) {
    if (f.t < first) {
      leftOut++;
      continue;
    }
    const s = starts.find((x) => x.t >= f.t);
    if (!s) continue;
    let gap = 0;
    let at = null;
    for (const [i, p] of sorted.entries()) {
      if (!qualifies(p)) continue;
      const next = sorted[i + 1];
      const from = Math.max(f.t, p.start);
      const holdsTo = next && next.start - p.end <= STOPPED_MS ? next.start : p.end;
      const to = Math.min(s.t, holdsTo);
      if (to > from) {
        gap += to - from;
        at ??= p;
      }
    }
    if (gap > 0)
      out.push({
        finished: f,
        started: s,
        gap,
        slotsFree: at?.slotsFree ?? null,
        waiting: at?.eligibleTasks[0] ?? null
      });
  }
  return { handoffs: out.sort((a, b) => a.finished.t - b.finished.t), leftOut };
}
var quantile = (sorted, q) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0;
function buildWaitsReport(input) {
  const top = input.top ?? 10;
  const cmds = cmdsOf(input.events);
  const passes = passesOf(input.events);
  if (!passes.length && !cmds.length) {
    return {
      title: "Dispatcher waits",
      notes: [input.eventsReason ?? "no `cmd` or `pass` events yet: they are written by a dispatcher with ASY-0006"],
      sections: [
        {
          title: "Passes",
          metrics: [unavailable("Passes", "no pass events recorded")]
        }
      ]
    };
  }
  const waits = waitsOf(passes, cmds);
  const longestPasses = [...passes].sort((a, b) => b.ms - a.ms).slice(0, top);
  const passTable = {
    title: "Longest passes",
    columns: ["Pass start (UTC)", "Seconds", "Commands", "Command seconds", "Free slots"],
    rows: longestPasses.map((p) => {
      const inPass = cmds.filter((c) => c.pass === p.id);
      return [
        hhmmss(p.start),
        secs(p.ms),
        inPass.length,
        secs(inPass.reduce((a, c) => a + c.ms, 0)),
        p.slotsFree === null ? null : `${p.slotsFree}/${p.slotsMax ?? "?"}`
      ];
    })
  };
  const waited = waits.filter((w) => w.behindOthers > 0).sort((a, b) => b.behindOthers - a.behindOthers).slice(0, top);
  const waitTable = {
    title: "Tasks that waited behind other tasks (per pass)",
    columns: ["Pass start (UTC)", "Task", "Waited behind others (s)", "Behind shared steps (s)", "Longest blocker"],
    rows: waited.map((w) => [
      hhmmss(w.pass.start),
      w.task,
      secs(w.behindOthers),
      secs(w.behindShared),
      w.worst ? `${w.worst.kind} of ${w.worst.task} (${secs(w.worst.ms)} s)` : null
    ])
  };
  const sortedPass = passes.map((p) => p.ms).sort((a, b) => a - b);
  const byKind = /* @__PURE__ */ new Map();
  for (const c of cmds) byKind.set(c.kind, [...byKind.get(c.kind) ?? [], c]);
  const kindRows = [...byKind.entries()].map(([kind, list]) => {
    const ms = list.map((c) => c.ms).sort((a, b) => a - b);
    return {
      kind,
      n: list.length,
      total: ms.reduce((a, b) => a + b, 0),
      p95: quantile(ms, 0.95),
      max: ms.at(-1) ?? 0
    };
  }).sort((a, b) => b.max - a.max);
  const kindTable = {
    title: "Commands by kind, slowest first",
    columns: ["Kind", "Count", "Total (s)", "p95 (s)", "Max (s)"],
    rows: kindRows.map((k) => [k.kind, k.n, secs(k.total), secs(k.p95), secs(k.max)])
  };
  const slowest = {
    title: "Slowest commands",
    columns: ["Started (UTC)", "Kind", "Task", "Seconds", "Outcome"],
    rows: [...cmds].sort((a, b) => b.ms - a.ms).slice(0, top).map((c) => [hhmmss(c.start), c.kind, c.task, secs(c.ms), c.ok ? "ok" : "failed"])
  };
  const beat = [...passes].sort((a, b) => b.beatGap - a.beatGap)[0];
  const { handoffs: hand, leftOut } = handoffsOf(input.events, passes);
  const gaps = hand.map((h) => h.gap).sort((a, b) => a - b);
  const handTable = {
    title: "Longest waits from an agent finishing to the next agent starting, with a task eligible and a slot free",
    columns: ["Finished (UTC)", "Event", "Next start", "Gap (s)", "Free slots", "Task that waited"],
    rows: [...hand].sort((a, b) => b.gap - a.gap).slice(0, top).map((h) => [
      hhmmss(h.finished.t),
      `${h.finished.type} ${h.finished.task}`,
      `${h.started.type} ${h.started.task}`,
      secs(h.gap),
      h.slotsFree,
      h.waiting
    ])
  };
  return {
    title: "Dispatcher waits",
    notes: [
      "Built from `cmd` and `pass` events. A task is seen through its own commands: its wait runs from the start of the pass to its first command; a task with no command in a pass is not listed. Commands run one at a time, so every second spent on another task counts as a second this task waited.",
      "Agent hand-off counts only time with a task eligible and an agent slot free (as seen by the passes; pauses over 10 minutes between passes count as the dispatcher being stopped). Finishes before the first pass event are left out; pass events without eligibility data count as nothing eligible.",
      "The heartbeat gap counts the dispatcher process only; a call longer than 30 s is covered by a helper process and does not count."
    ],
    sections: [
      {
        title: "Passes",
        metrics: [
          { name: "Passes", value: passes.length },
          { name: "Median pass", value: secs(quantile(sortedPass, 0.5)), unit: "s" },
          { name: "Longest pass", value: secs(sortedPass.at(-1) ?? 0), unit: "s" },
          { name: "Commands recorded", value: cmds.length }
        ],
        tables: [passTable]
      },
      { title: "Waiting behind other tasks", tables: [waitTable] },
      { title: "Commands", tables: [kindTable, slowest] },
      {
        title: "Heartbeat",
        metrics: beat ? [
          { name: "Longest time without a heartbeat", value: secs(beat.beatGap), unit: "s" },
          { name: "In the pass starting", value: hhmmss(beat.start) }
        ] : [unavailable("Longest time without a heartbeat", "no pass events")]
      },
      {
        title: "Agent hand-off",
        metrics: gaps.length ? [
          { name: "Hand-offs with a task waiting", value: gaps.length },
          { name: "p95 gap", value: secs(quantile(gaps, 0.95)), unit: "s" },
          { name: "Finishes before the first pass event (left out)", value: leftOut },
          { name: "Median gap", value: secs(quantile(gaps, 0.5)), unit: "s" },
          { name: "Longest gap", value: secs(gaps.at(-1) ?? 0), unit: "s" }
        ] : [
          unavailable(
            "Hand-offs with a task waiting",
            `no agent finish was followed by a wait with an eligible task and a free slot; ${leftOut} finish(es) before the first pass event left out`
          )
        ],
        tables: gaps.length ? [handTable] : []
      }
    ]
  };
}

// packages/core/src/config/defaults.ts
var AGENT_CONFIG_PATHS = [
  ".claude/**",
  ".mcp.json",
  "**/CLAUDE.md",
  "**/CLAUDE.local.md",
  "packages/sf/rules/**"
];
var DEFAULTS = {
  dispatcher: {
    poll_interval_minutes: 1,
    max_parallel_workers: 3,
    stale_doing_hours: 2,
    freeze_gap_minutes: 30,
    paused: false,
    command_timeout_seconds: 120,
    min_free_mb: 256,
    max_pass_failures: 10,
    exit_when_idle: false,
    max_network_calls: 4,
    max_heavy_commands: 1
  },
  git: { branch_prefix: "task/", worktree_dir: ".worktrees", open_pr: true, draft_pr: false, base_branch: null },
  recovery: {
    enabled: true,
    max_retries: 3,
    backoff_minutes: 10,
    breaker_failures: 3,
    breaker_minutes: 30,
    ci_heal: { enabled: true, mode: "propose", daily_limit: 3, max_reruns: 2 }
  },
  merge: {
    mode: "auto",
    rereview: "overlap",
    rereview_paths: ["packages/*/src/**"],
    max_attempts: 3,
    max_conflict_rounds: 5,
    pr_label: "approved",
    pr_label_hold: "do-not-merge",
    pr_label_human: "needs-human-merge",
    protected_paths: [
      ".github/**",
      ".githooks/**",
      "package.json",
      "pnpm-lock.yaml",
      "**/CODEOWNERS",
      ".oxlintrc.json",
      "**/.gitattributes",
      ...AGENT_CONFIG_PATHS
    ],
    pr_method: "squash"
  },
  feedback: { authors: "collaborators" },
  human: {
    check_timeout_seconds: 20,
    check_allow: [
      "gh api",
      "gh repo view",
      "gh run list",
      "git ls-remote",
      "test ",
      "[ ",
      "curl -fsS",
      "dig",
      "nslookup"
    ]
  },
  planner: { model: null, effort: null, max_minutes: 20 },
  resolver: { model: null, effort: null, max_minutes: 20 },
  scheduler: {
    overlap: "serialize",
    scout: true,
    max_parallel_scouts: 2,
    scout_minutes: 5,
    scout_model: null,
    scout_effort: null,
    ignore: ["**/dist/**"],
    soft_paths: ["**/README.md", "**/*.md", "**/test/**"]
  },
  ci: { max_rounds: 3, required_checks: [], start_wait_minutes: 30 },
  quality: { gating_workflows: ["CI"] },
  control_sync: {
    mode: "off",
    interval_minutes: 10,
    paths: ["tasks/", "projects/", "ideas/"],
    author_name: null,
    author_email: null
  },
  setup: {},
  fixups: {},
  budget: { default_max_tokens: null, default_max_usd: null, weekly_usage_guard_pct: null },
  status_line: { disk_warn_mb: 51200, disk_alert_mb: 20480, usage_7d_pct: 70 },
  retention: { logs_days: 30, events_max_mb: 20 },
  reviewer: {
    enabled: true,
    max_parallel_reviewers: 2,
    max_rework_rounds: 2,
    max_review_minutes: 30,
    run_checks: "when_no_ci",
    model: null,
    effort: null
  },
  auditor: { model: "opus", effort: "high", max_minutes: 30, max_parallel_auditors: 1 },
  gardener: {
    model: "sonnet",
    effort: "low",
    max_tokens: 2e5,
    max_files: 5,
    max_changed_lines: 150,
    pr_timeout_days: 7,
    tools: {},
    forbidden_paths: {}
  },
  workers: {
    run_tests: true,
    on_ambiguity: "assume",
    max_task_hours: 4,
    max_parallel_builders: null,
    claude_command: "claude",
    model: null,
    effort: null,
    permission_mode: "auto",
    allowed_tools: null
  }
};

// packages/core/src/tasks/types.ts
var PRIORITIES = ["low", "medium", "high", "critical"];
var PROJECT_STATUSES = ["draft", "planning", "active", "paused", "done", "cancelled"];

// packages/core/src/tasks/fields.ts
var T = ["task"];
var P = ["project"];
var TP = ["task", "project"];
var TASK_STATUSES = ["todo", "doing", "review", "done", "blocked", "cancelled"];
var REVIEW_VERDICTS = ["pending", "approved", "changes_requested", "sent_back", "failed"];
var REWORK_REASONS = ["review", "human", "ci"];
var MERGE_MODES = ["auto", "manual"];
var OVERLAP_MODES = ["serialize", "off"];
var CI_STATES = ["green", "pending", "red"];
var FIELDS = [
  // identity and planning (people and the planner)
  {
    name: "id",
    scope: P,
    type: "string",
    owner: "human",
    writtenBy: "planner, `sf-planner`",
    description: "Project id: 2 to 6 capital letters, unique, fixed."
  },
  {
    name: "status",
    scope: TP,
    type: "enum",
    values: [...TASK_STATUSES, ...PROJECT_STATUSES.filter((s) => !TASK_STATUSES.includes(s))],
    owner: "dispatcher",
    writtenBy: "dispatcher, builder (via journal), people",
    description: "Task: todo, doing, review, done, blocked, cancelled. Project: draft, planning, active, paused, done, cancelled."
  },
  {
    name: "priority",
    scope: P,
    type: "enum",
    values: PRIORITIES,
    owner: "human",
    writtenBy: "person or planner",
    description: "Project priority; critical is picked first."
  },
  {
    name: "repo",
    scope: T,
    type: "string",
    owner: "human",
    writtenBy: "person or planner",
    description: "Repo the task changes: a folder under `.repos/`, a GitHub URL or `.`. Omitted for research or writing tasks."
  },
  {
    name: "repos",
    scope: P,
    type: "list",
    owner: "human",
    writtenBy: "person or planner",
    description: "Repos the project uses; missing ones are cloned when the project is approved."
  },
  {
    name: "depends_on",
    scope: T,
    type: "list",
    owner: "human",
    writtenBy: "person or planner",
    description: "Task names that must be done first."
  },
  {
    name: "touches",
    scope: T,
    type: "list",
    owner: "agent",
    writtenBy: "person, planner or scout",
    description: "Files, directories or globs the task will edit; overlapping tasks run one at a time."
  },
  {
    name: "assignee",
    scope: T,
    type: "enum",
    values: ["agent", "human"],
    owner: "human",
    writtenBy: "person or planner",
    description: "`human` marks a step only a person can do."
  },
  {
    name: "audit",
    scope: T,
    type: "string",
    owner: "human",
    writtenBy: "person or planner",
    description: "Marks the task as an audit and names its lens, one lowercase word such as `security`. Needs a `repo`; never a human task."
  },
  {
    name: "category",
    scope: T,
    type: "string",
    owner: "agent",
    writtenBy: "gardener",
    description: "Gardener records only: the clean-up category the record belongs to."
  },
  {
    name: "dir_hash",
    scope: T,
    type: "string",
    owner: "agent",
    writtenBy: "gardener",
    description: "Gardener records only: hash of the directory the clean-up covers, to tell when it changed."
  },
  {
    name: "check",
    scope: T,
    type: "string",
    owner: "human",
    writtenBy: "person or planner",
    description: "Human tasks only: a shell command whose exit 0 completes the task."
  },
  {
    name: "merge",
    scope: TP,
    type: "enum",
    values: MERGE_MODES,
    owner: "human",
    writtenBy: "person",
    description: "Overrides `merge.mode` for the task or project."
  },
  {
    name: "overlap",
    scope: TP,
    type: "enum",
    values: OVERLAP_MODES,
    owner: "human",
    writtenBy: "person",
    description: "Overrides `scheduler.overlap` for the task or project."
  },
  {
    name: "protected_paths",
    scope: TP,
    type: "list",
    owner: "human",
    writtenBy: "person",
    description: "Globs a PR may not change without a human merge, added to `merge.protected_paths`."
  },
  {
    name: "max_tokens",
    scope: P,
    type: "number",
    owner: "human",
    writtenBy: "person",
    description: "Token budget of the project (input plus output); overrides `budget.default_max_tokens`."
  },
  {
    name: "max_usd",
    scope: P,
    type: "number",
    owner: "human",
    writtenBy: "person",
    description: "Dollar budget of the project (`total_cost_usd` of its agent runs); overrides `budget.default_max_usd`."
  },
  {
    name: "change",
    scope: P,
    type: "enum",
    values: ["draft", "planning"],
    owner: "dispatcher",
    writtenBy: "projects, planner",
    description: "A requested change to an active project: `draft` while it is being written, `planning` once approved."
  },
  // task lifecycle (dispatcher)
  {
    name: "branch",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "builder start",
    description: "The task branch."
  },
  {
    name: "base_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "builder start",
    description: "The base branch commit the task branch started from."
  },
  {
    name: "started",
    scope: T,
    type: "timestamp",
    owner: "dispatcher",
    writtenBy: "builder start",
    description: "When the builder last started."
  },
  {
    name: "updated",
    scope: T,
    type: "timestamp",
    owner: "dispatcher",
    writtenBy: "every writer",
    description: "When the dispatcher last changed the task; `stale_doing_hours` counts from it."
  },
  {
    name: "pr",
    scope: T,
    type: "string",
    owner: "agent",
    writtenBy: "builder (`sf-builder result --pr`)",
    description: "URL of the pull request."
  },
  {
    name: "resume",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "project resume, builder start",
    description: "The task was running when its project was paused; the builder continues instead of restarting."
  },
  {
    name: "scouted",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "scout",
    description: "A scout already guessed `touches` (or failed); it is not scouted again."
  },
  {
    name: "blocked_reason",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "dispatcher, journal",
    description: "Code explaining `status: blocked` (see docs/TAXONOMY.md); cleared when the task leaves `blocked`."
  },
  {
    name: "blocked_detail",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "dispatcher, journal",
    description: "First line of the detail behind `blocked_reason` (redacted, capped), captured when the task is blocked; cleared when it leaves `blocked`."
  },
  {
    name: "done_via",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "finish, journal, human tasks",
    description: "Why the task is `done`: `merged_by_dispatcher`, `merged_by_person`, `delivered`, `check_passed` or `done_by_hand` (see docs/TAXONOMY.md)."
  },
  {
    name: "blocked_dep",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "pass",
    description: "The cancelled dependency that blocked the task."
  },
  // retries (self-healing)
  {
    name: "retries",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "Automatic builder retries after a transient failure; reset when the task reaches review."
  },
  {
    name: "publish_failures",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "Consecutive passes in which publishing the branch (push, PR create or edit) failed; at `recovery.max_retries` the task blocks as `publish_failed`. Reset to 0 on success."
  },
  {
    name: "nudged",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "The builder ended ok without reporting `result` or `blocked` and was resumed once with a nudge; a second such exit blocks. Cleared when the task reaches review."
  },
  {
    name: "retry_after",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "Epoch milliseconds before which a retry does not start (backoff)."
  },
  {
    name: "review_retries",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "reviewer",
    description: "Automatic re-reviews after a transient reviewer failure."
  },
  // review and rework
  {
    name: "review_verdict",
    scope: T,
    type: "enum",
    values: REVIEW_VERDICTS,
    owner: "agent",
    writtenBy: "reviewer (journal), dispatcher",
    description: "Outcome of the latest review."
  },
  {
    name: "reviewed_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "reviewer, merge",
    description: "The branch tip that was last reviewed."
  },
  {
    name: "rework_round",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "reviewer, feedback",
    description: "Rework rounds sent back by review or human feedback."
  },
  {
    name: "rework_reason",
    scope: T,
    type: "enum",
    values: REWORK_REASONS,
    owner: "dispatcher",
    writtenBy: "reviewer, feedback, merge",
    description: "Why the task went back to the builder."
  },
  {
    name: "feedback_at",
    scope: T,
    type: "timestamp",
    owner: "dispatcher",
    writtenBy: "feedback",
    description: "Time of the latest PR feedback already handled."
  },
  {
    name: "feedback_threads",
    scope: T,
    type: "list",
    owner: "dispatcher",
    writtenBy: "feedback",
    description: "Ids of the PR review threads already sent to the builder."
  },
  // merge and CI
  {
    name: "conflict_round",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Resolver rounds spent on merge conflicts."
  },
  {
    name: "merge_attempts",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Failed merge attempts; `merge.max_attempts` blocks the task."
  },
  {
    name: "human_merge",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Protected files that hold the PR for a human merge."
  },
  {
    name: "human_hold",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Why the approved PR waits for a person (`merge: manual`, `protected path` or both); set once the PR carries the human-merge label."
  },
  {
    name: "ci_state",
    scope: T,
    type: "enum",
    values: CI_STATES,
    owner: "dispatcher",
    writtenBy: "merge",
    description: "State of the PR checks at the last pass."
  },
  {
    name: "ci_round",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Rework rounds caused by red CI; `ci.max_rounds` blocks the task."
  },
  {
    name: "ci_rerun_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "The tip whose failed CI jobs were already rerun once."
  },
  {
    name: "ci_rerun_at",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Epoch milliseconds of that rerun."
  },
  {
    name: "ci_heal_reruns",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Free re-runs (infra or flaky verdict) done at this tip; `recovery.ci_heal.max_reruns` caps them."
  },
  {
    name: "ci_format_free",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Format-only CI rework rounds already given for free (the first one does not count as a CI round)."
  },
  {
    name: "ci_signature",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "On a fix task filed for red CI: the failure signature key it fixes (one open fix task per signature)."
  },
  {
    name: "ci_heal_manual",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "On a fix task whose pull request changes engine or core source: merge mode is manual."
  },
  {
    name: "ci_heal_scan_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "On a fix task: the branch tip whose diff was last scanned (scan and path limits)."
  },
  {
    name: "ci_heal_filed_at",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "Epoch milliseconds when the fix task was filed; counted against `recovery.ci_heal.daily_limit`."
  },
  {
    name: "ci_heal_fix",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "The fix task a blocked task waits on (red CI shared with others); cleared when it is retried."
  },
  {
    name: "ci_heal_key",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "The failure signature key behind `ci_heal_fix`."
  },
  {
    name: "ci_heal_retried",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "Comma-separated signature keys this task was already retried for after a fix task; each is retried once."
  },
  {
    name: "ci_wait_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "The tip whose required CI checks were first seen missing or failed to start (see `ci_wait_at`)."
  },
  {
    name: "ci_wait_at",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: 'Epoch milliseconds when that wait began; `ci.start_wait_minutes` later the task shows "CI did not run".'
  },
  {
    name: "ci_no_run",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "The tip CI did not run on, after the wait; `none` once checks appeared. Shown under NEEDS YOU."
  },
  {
    name: "ci_seen",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: 'The tip for which "no checks configured" was already noted.'
  }
];
var FIELD_NAMES = new Set(FIELDS.map((f) => f.name));
var EVENT_SPECS = {
  eligible: "A task became eligible to start (first time seen).",
  status: "A task changed status (`from`, `to`).",
  done: "A task finished (`why`, `via`, plus merge stats).",
  sent_back: "A task went back to the builder (`reason`, `round`).",
  ci_verdict: "A task blocked at the CI round limit got a verdict on its red CI (`verdict`, `why`, `signatures`, `base`, `other_prs`, `file_in_diff`, `flipped`); log only.",
  ci_heal_rerun: "A red PR with an infra or flaky verdict had its failed jobs re-run without counting a CI round (`verdict`, `why`, `checks`, `rerun`).",
  ci_heal_fix_filed: "A fix task was filed for a red-CI failure signature shared with the base or other PRs (`signature`, `for`, `mode`).",
  ci_heal_fix_refused: "A fix task's pull request was refused by the diff scan or the path limits (`refusals`).",
  ci_heal_waiting: "A red PR was blocked on the fix task for its failure (`signature`, `fix`) without counting a CI round.",
  ci_heal_retry: "A task waiting on a finished fix task was put back to todo once (`signature`, `fix`).",
  ci_format_round: "A red PR failing only on formatting was sent back with the formatter diff (`free` 1 for the free first round, `round`).",
  review_recovered: "A stuck rejected review (no agent working on it) was sent back for rework (`round`, `limit`, `sha`).",
  builder_started: "A builder started (`round`, `reason`).",
  scout_started: "A scout started.",
  review_started: "A reviewer started (`round`, `sha`).",
  resolver_started: "A conflict resolver started (`files`, `round`).",
  planner_started: "A project planner started.",
  auditor_started: "An auditor started (`lens`).",
  conflict: "The PR conflicts with the base (`round`, `files`).",
  synced: "The base branch was merged into the task branch.",
  journal_applied: "Entries of an agent journal were applied (`entries`).",
  journal_dropped: "Entries of an agent journal were dropped (`entries`, `reasons`).",
  task_edit_reverted: "An agent edit of a task file was reverted (`fields`, `role`).",
  builder_finished: "A builder run ended, with usage.",
  reviewer_finished: "A reviewer run ended, with usage.",
  scout_finished: "A scout run ended, with usage.",
  resolver_finished: "A resolver run ended, with usage.",
  planner_finished: "A planner run ended, with usage.",
  auditor_finished: "An auditor run ended, with usage (`outcome`, `timed_out`).",
  auditor_timeout: "An auditor ran past `auditor.max_minutes` and was stopped (`minutes`).",
  auditor_retry: "An auditor ended on a transient failure and the task was put back for another run (`kind`, `retry`).",
  cmd: "A command the dispatcher ran and waited for (`kind`, `ms`, `ok`, `start`, `pass`; `task` is the task it was for, null when shared). Timing for the wait report.",
  pass: "One scheduling pass ended (`pass`, `start`, `end`, `ms`, `slots_free`, `slots_max`, `max_beat_gap_ms`).",
  worker_finished: "Legacy name of `builder_finished`; still read by metrics."
};
var EVENT_TYPES = Object.keys(EVENT_SPECS);

// packages/core/src/locations/index.ts
import fs2 from "node:fs";
import path2 from "node:path";
var isFactoryFolder = (d) => fs2.existsSync(path2.join(d, "config.yml")) && fs2.existsSync(path2.join(d, "projects"));
function locatePluginRoot(o) {
  const env = o.env ?? process.env;
  return env.CLAUDE_PLUGIN_ROOT ? path2.resolve(env.CLAUDE_PLUGIN_ROOT) : path2.resolve(o.bundleDir, "..");
}
function locateFactory(o) {
  const env = o.env ?? process.env;
  const cwd = o.cwd ?? process.cwd();
  const root = locatePluginRoot(o);
  if (env.FACTORY_CONTROL) return path2.resolve(env.FACTORY_CONTROL);
  if (isFactoryFolder(cwd)) return cwd;
  const sibling = path2.join(root, "..", "factory-control");
  if (fs2.existsSync(sibling)) return path2.resolve(sibling);
  const sample = path2.join(root, "..", "..", "examples", "factory");
  if (fs2.existsSync(sample)) return path2.resolve(sample);
  return root;
}

// packages/meta/src/report/args.ts
var ArgError = class extends Error {
};
var common = [
  { name: "json", description: "print the report as JSON", type: "boolean" },
  { name: "help", description: "show this help", type: "boolean" },
  {
    name: "factory",
    description: "factory folder (default: $FACTORY_CONTROL, else the resolved factory folder)",
    type: "string"
  }
];
function parseArgs(argv, specs, o) {
  const all = [...common, ...specs];
  const flags = {};
  for (const s of specs) if (s.default !== void 0) flags[s.name] = s.default;
  const positionals = [];
  let json = false;
  let help = false;
  let factory;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    const spec = all.find((s) => s.name === name);
    if (!spec) throw new ArgError(`unknown flag: --${name}`);
    let value = eq === -1 ? void 0 : arg.slice(eq + 1);
    if (spec.type === "boolean") {
      if (value !== void 0) throw new ArgError(`--${name} takes no value`);
    } else if (value === void 0) {
      value = argv[++i];
      if (value === void 0) throw new ArgError(`--${name} needs a value`);
    }
    let parsed = true;
    if (spec.type === "string") parsed = value;
    if (spec.type === "number") {
      parsed = Number(value);
      if (value.trim() === "" || !Number.isFinite(parsed))
        throw new ArgError(`--${name} needs a number, got "${value}"`);
    }
    if (name === "json") json = true;
    else if (name === "help") help = true;
    else if (name === "factory") factory = parsed;
    else flags[name] = parsed;
  }
  return {
    json,
    help,
    factory: factory ? factory : locateFactory({ bundleDir: o.bundleDir, env: o.env, cwd: o.cwd }),
    flags,
    positionals
  };
}
function helpText(command, summary2, specs) {
  const rows = [...common, ...specs].map((s) => {
    const arg = s.type === "boolean" ? "" : s.type === "number" ? " <n>" : " <value>";
    const def = s.default === void 0 ? "" : ` (default: ${s.default})`;
    return [`  --${s.name}${arg}`, `${s.description}${def}`];
  });
  const width = Math.max(...rows.map(([a]) => a.length));
  return [
    `Usage: ${command} [flags]`,
    "",
    summary2,
    "",
    "Flags:",
    ...rows.map(([a, d]) => `${a.padEnd(width)}  ${d}`),
    ""
  ].join("\n");
}

// packages/meta/src/report/json.ts
function toJsonValue(r) {
  return {
    title: r.title,
    notes: r.notes ?? [],
    sections: r.sections.map((s) => ({
      title: s.title,
      metrics: (s.metrics ?? []).map((m) => ({
        name: m.name,
        value: m.value,
        unit: m.unit ?? null,
        unavailable: isUnavailable(m) ? reasonOf(m) : null
      })),
      tables: (s.tables ?? []).map((t) => ({ title: t.title ?? null, columns: t.columns, rows: t.rows })),
      notes: s.notes ?? []
    }))
  };
}
function renderJson(r) {
  return JSON.stringify(toJsonValue(r), null, 2) + "\n";
}

// packages/meta/src/report/markdown.ts
var cell = (v) => v === null ? "\u2014" : String(v).replace(/[\\|]/g, "\\$&").replace(/\r?\n/g, " ");
function metricLine(m) {
  if (isUnavailable(m)) return `- ${m.name}: unavailable (${reasonOf(m)})`;
  return `- ${m.name}: ${m.value}${m.unit ? ` ${m.unit}` : ""}`;
}
function tableLines(t) {
  const out = [];
  if (t.title) out.push(`**${t.title}**`, "");
  out.push(`| ${t.columns.map(cell).join(" | ")} |`, `| ${t.columns.map(() => "---").join(" | ")} |`);
  for (const row of t.rows) out.push(`| ${row.map(cell).join(" | ")} |`);
  return out;
}
function renderMarkdown(r) {
  const lines = [`# ${r.title}`, ""];
  for (const n of r.notes ?? []) lines.push(`> ${n}`);
  if (r.notes?.length) lines.push("");
  for (const s of r.sections) {
    lines.push(`## ${s.title}`, "");
    if (s.metrics?.length) lines.push(...s.metrics.map(metricLine), "");
    for (const t of s.tables ?? []) lines.push(...tableLines(t), "");
    for (const n of s.notes ?? []) lines.push(`> ${n}`);
    if (s.notes?.length) lines.push("");
  }
  const missing = unavailableMetrics(r);
  if (missing.length) {
    lines.push("## Unavailable", "");
    for (const { section, metric } of missing) lines.push(`- ${section} / ${metric.name}: ${reasonOf(metric)}`);
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

// packages/meta/src/commands/waits.ts
var summary = "Reports where the dispatcher makes work wait: pass length, waits behind other tasks, slowest commands, heartbeat gap, agent hand-off.";
var bundleDir = path3.dirname(fileURLToPath(import.meta.url));
try {
  const args = parseArgs(process.argv.slice(2), [], { bundleDir });
  if (args.help) {
    process.stdout.write(helpText("node packages/meta/dist/waits.mjs", summary, []));
  } else {
    const ev = readEvents(args.factory);
    const report = buildWaitsReport({ events: ev.events, eventsReason: ev.reason });
    process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
  }
} catch (e) {
  console.error(e instanceof ArgError ? `${e.message}
` : `waits: ${e.message}
`);
  process.exitCode = 1;
}
