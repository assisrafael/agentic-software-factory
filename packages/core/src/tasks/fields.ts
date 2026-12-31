/**
 * The registry of every frontmatter field the factory reads or writes, and of the event types in
 * `.dispatcher/events.jsonl`. The engine, the generated `docs/FIELDS.md` and (later) the linter share it.
 * A test fails when the engine writes a field that is not listed here.
 */
import { PRIORITIES, PROJECT_STATUSES } from './types.ts';

export type FieldOwner = 'human' | 'dispatcher' | 'agent';
export type FieldType = 'string' | 'number' | 'boolean' | 'list' | 'enum' | 'timestamp';
export type FieldScope = 'task' | 'project';

export interface FieldSpec {
  name: string;
  /** Where the field appears: a task file, a `project.md`, or both. */
  scope: readonly FieldScope[];
  type: FieldType;
  /** The allowed values of an `enum` (or the usual values of a string); absent for free values. */
  values?: readonly string[];
  /** Who normally sets it: a person, the dispatcher (engine), or an agent through its role CLI. */
  owner: FieldOwner;
  /** The module or role that writes it (a human field is written by the person). */
  writtenBy: string;
  description: string;
}

const T = ['task'] as const;
const P = ['project'] as const;
const TP = ['task', 'project'] as const;

export const TASK_STATUSES = ['todo', 'doing', 'review', 'done', 'blocked', 'cancelled'] as const;
export const REVIEW_VERDICTS = ['pending', 'approved', 'changes_requested', 'sent_back', 'failed'] as const;
export const REWORK_REASONS = ['review', 'human', 'ci'] as const;
export const MERGE_MODES = ['auto', 'manual'] as const;
export const OVERLAP_MODES = ['serialize', 'off'] as const;
export const CI_STATES = ['green', 'pending', 'red'] as const;

export const FIELDS: readonly FieldSpec[] = [
  // identity and planning (people and the planner)
  {
    name: 'id',
    scope: P,
    type: 'string',
    owner: 'human',
    writtenBy: 'planner, `sf-planner`',
    description: 'Project id: 2 to 6 capital letters, unique, fixed.',
  },
  {
    name: 'status',
    scope: TP,
    type: 'enum',
    values: [...TASK_STATUSES, ...PROJECT_STATUSES.filter((s) => !(TASK_STATUSES as readonly string[]).includes(s))],
    owner: 'dispatcher',
    writtenBy: 'dispatcher, builder (via journal), people',
    description:
      'Task: todo, doing, review, done, blocked, cancelled. Project: draft, planning, active, paused, done, cancelled.',
  },
  {
    name: 'priority',
    scope: P,
    type: 'enum',
    values: PRIORITIES,
    owner: 'human',
    writtenBy: 'person or planner',
    description: 'Project priority; critical is picked first.',
  },
  {
    name: 'repo',
    scope: T,
    type: 'string',
    owner: 'human',
    writtenBy: 'person or planner',
    description:
      'Repo the task changes: a folder under `.repos/`, a GitHub URL or `.`. Omitted for research or writing tasks.',
  },
  {
    name: 'repos',
    scope: P,
    type: 'list',
    owner: 'human',
    writtenBy: 'person or planner',
    description: 'Repos the project uses; missing ones are cloned when the project is approved.',
  },
  {
    name: 'depends_on',
    scope: T,
    type: 'list',
    owner: 'human',
    writtenBy: 'person or planner',
    description: 'Task names that must be done first.',
  },
  {
    name: 'touches',
    scope: T,
    type: 'list',
    owner: 'agent',
    writtenBy: 'person, planner or scout',
    description: 'Files, directories or globs the task will edit; overlapping tasks run one at a time.',
  },
  {
    name: 'assignee',
    scope: T,
    type: 'enum',
    values: ['agent', 'human'],
    owner: 'human',
    writtenBy: 'person or planner',
    description: '`human` marks a step only a person can do.',
  },
  {
    name: 'audit',
    scope: T,
    type: 'string',
    owner: 'human',
    writtenBy: 'person or planner',
    description:
      'Marks the task as an audit and names its lens, one lowercase word such as `security`. Needs a `repo`; never a human task.',
  },
  {
    name: 'category',
    scope: T,
    type: 'string',
    owner: 'agent',
    writtenBy: 'gardener',
    description: 'Gardener records only: the clean-up category the record belongs to.',
  },
  {
    name: 'dir_hash',
    scope: T,
    type: 'string',
    owner: 'agent',
    writtenBy: 'gardener',
    description: 'Gardener records only: hash of the directory the clean-up covers, to tell when it changed.',
  },
  {
    name: 'issue',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'tracker import',
    description: 'URL of the GitHub issue an imported task came from (`https://github.com/<owner>/<repo>/issues/<n>`).',
  },
  {
    name: 'project',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'tracker import',
    description: 'Name of the project an imported task belongs to (a folder under `projects/`).',
  },
  {
    name: 'check',
    scope: T,
    type: 'string',
    owner: 'human',
    writtenBy: 'person or planner',
    description: 'Human tasks only: a shell command whose exit 0 completes the task.',
  },
  {
    name: 'merge',
    scope: TP,
    type: 'enum',
    values: MERGE_MODES,
    owner: 'human',
    writtenBy: 'person',
    description: 'Overrides `merge.mode` for the task or project.',
  },
  {
    name: 'overlap',
    scope: TP,
    type: 'enum',
    values: OVERLAP_MODES,
    owner: 'human',
    writtenBy: 'person',
    description: 'Overrides `scheduler.overlap` for the task or project.',
  },
  {
    name: 'protected_paths',
    scope: TP,
    type: 'list',
    owner: 'human',
    writtenBy: 'person',
    description: 'Globs a PR may not change without a human merge, added to `merge.protected_paths`.',
  },
  {
    name: 'max_tokens',
    scope: P,
    type: 'number',
    owner: 'human',
    writtenBy: 'person',
    description: 'Token budget of the project (input plus output); overrides `budget.default_max_tokens`.',
  },
  {
    name: 'max_usd',
    scope: P,
    type: 'number',
    owner: 'human',
    writtenBy: 'person',
    description:
      'Dollar budget of the project (`total_cost_usd` of its agent runs); overrides `budget.default_max_usd`.',
  },
  {
    name: 'change',
    scope: P,
    type: 'enum',
    values: ['draft', 'planning'],
    owner: 'dispatcher',
    writtenBy: 'projects, planner',
    description:
      'A requested change to an active project: `draft` while it is being written, `planning` once approved.',
  },
  // task lifecycle (dispatcher)
  {
    name: 'branch',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'builder start',
    description: 'The task branch.',
  },
  {
    name: 'base_sha',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'builder start',
    description: 'The base branch commit the task branch started from.',
  },
  {
    name: 'started',
    scope: T,
    type: 'timestamp',
    owner: 'dispatcher',
    writtenBy: 'builder start',
    description: 'When the builder last started.',
  },
  {
    name: 'updated',
    scope: T,
    type: 'timestamp',
    owner: 'dispatcher',
    writtenBy: 'every writer',
    description: 'When the dispatcher last changed the task; `stale_doing_hours` counts from it.',
  },
  {
    name: 'pr',
    scope: T,
    type: 'string',
    owner: 'agent',
    writtenBy: 'builder (`sf-builder result --pr`)',
    description: 'URL of the pull request.',
  },
  {
    name: 'resume',
    scope: T,
    type: 'boolean',
    owner: 'dispatcher',
    writtenBy: 'project resume, builder start',
    description: 'The task was running when its project was paused; the builder continues instead of restarting.',
  },
  {
    name: 'scouted',
    scope: T,
    type: 'boolean',
    owner: 'dispatcher',
    writtenBy: 'scout',
    description: 'A scout already guessed `touches` (or failed); it is not scouted again.',
  },
  {
    name: 'blocked_reason',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'dispatcher, journal',
    description: 'Code explaining `status: blocked` (see docs/TAXONOMY.md); cleared when the task leaves `blocked`.',
  },
  {
    name: 'blocked_detail',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'dispatcher, journal',
    description:
      'First line of the detail behind `blocked_reason` (redacted, capped), captured when the task is blocked; cleared when it leaves `blocked`.',
  },
  {
    name: 'done_via',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'finish, journal, human tasks',
    description:
      'Why the task is `done`: `merged_by_dispatcher`, `merged_by_person`, `delivered`, `check_passed` or `done_by_hand` (see docs/TAXONOMY.md).',
  },
  {
    name: 'blocked_dep',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'pass',
    description: 'The cancelled dependency that blocked the task.',
  },
  // retries (self-healing)
  {
    name: 'retries',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'builder',
    description: 'Automatic builder retries after a transient failure; reset when the task reaches review.',
  },
  {
    name: 'publish_failures',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'builder',
    description:
      'Consecutive passes in which publishing the branch (push, PR create or edit) failed; at `recovery.max_retries` the task blocks as `publish_failed`. Reset to 0 on success.',
  },
  {
    name: 'nudged',
    scope: T,
    type: 'boolean',
    owner: 'dispatcher',
    writtenBy: 'builder',
    description:
      'The builder ended ok without reporting `result` or `blocked` and was resumed once with a nudge; a second such exit blocks. Cleared when the task reaches review.',
  },
  {
    name: 'retry_after',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'builder',
    description: 'Epoch milliseconds before which a retry does not start (backoff).',
  },
  {
    name: 'review_retries',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'reviewer',
    description: 'Automatic re-reviews after a transient reviewer failure.',
  },
  // review and rework
  {
    name: 'review_verdict',
    scope: T,
    type: 'enum',
    values: REVIEW_VERDICTS,
    owner: 'agent',
    writtenBy: 'reviewer (journal), dispatcher',
    description: 'Outcome of the latest review.',
  },
  {
    name: 'reviewed_sha',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'reviewer, merge',
    description: 'The branch tip that was last reviewed.',
  },
  {
    name: 'rework_round',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'reviewer, feedback',
    description: 'Rework rounds sent back by review or human feedback.',
  },
  {
    name: 'rework_reason',
    scope: T,
    type: 'enum',
    values: REWORK_REASONS,
    owner: 'dispatcher',
    writtenBy: 'reviewer, feedback, merge',
    description: 'Why the task went back to the builder.',
  },
  {
    name: 'feedback_at',
    scope: T,
    type: 'timestamp',
    owner: 'dispatcher',
    writtenBy: 'feedback',
    description: 'Time of the latest PR feedback already handled.',
  },
  {
    name: 'feedback_threads',
    scope: T,
    type: 'list',
    owner: 'dispatcher',
    writtenBy: 'feedback',
    description: 'Ids of the PR review threads already sent to the builder.',
  },
  {
    name: 'feedback_summary',
    scope: T,
    type: 'boolean',
    owner: 'dispatcher',
    writtenBy: 'feedback',
    description: 'A summary comment is owed on the PR once the rework is approved (forge without thread replies).',
  },
  // merge and CI
  {
    name: 'conflict_round',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'Resolver rounds spent on merge conflicts.',
  },
  {
    name: 'merge_attempts',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'Failed merge attempts; `merge.max_attempts` blocks the task.',
  },
  {
    name: 'human_merge',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'Protected files that hold the PR for a human merge.',
  },
  {
    name: 'human_hold',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description:
      'Why the approved PR waits for a person (`merge: manual`, `protected path` or both); set once the PR carries the human-merge label.',
  },
  {
    name: 'ci_state',
    scope: T,
    type: 'enum',
    values: CI_STATES,
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'State of the PR checks at the last pass.',
  },
  {
    name: 'ci_round',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'Rework rounds caused by red CI; `ci.max_rounds` blocks the task.',
  },
  {
    name: 'ci_rerun_sha',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'The tip whose failed CI jobs were already rerun once.',
  },
  {
    name: 'ci_rerun_at',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'Epoch milliseconds of that rerun.',
  },
  {
    name: 'ci_heal_reruns',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'Free re-runs (infra or flaky verdict) done at this tip; `recovery.ci_heal.max_reruns` caps them.',
  },
  {
    name: 'rework_sync_tries',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'pass',
    description: 'Resolver runs started to merge the base branch before a rework builder (not a round counter).',
  },
  {
    name: 'ci_format_free',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'Format-only CI rework rounds already given for free (the first one does not count as a CI round).',
  },
  {
    name: 'ci_signature',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'ci-heal',
    description:
      'On a fix task filed for red CI: the failure signature key it fixes (one open fix task per signature).',
  },
  {
    name: 'ci_heal_manual',
    scope: T,
    type: 'boolean',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'On a fix task whose pull request changes engine or core source: merge mode is manual.',
  },
  {
    name: 'ci_heal_scan_sha',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'On a fix task: the branch tip whose diff was last scanned (scan and path limits).',
  },
  {
    name: 'ci_heal_filed_at',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'ci-heal',
    description: 'Epoch milliseconds when the fix task was filed; counted against `recovery.ci_heal.daily_limit`.',
  },
  {
    name: 'ci_heal_fix',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'ci-heal',
    description: 'The fix task a blocked task waits on (red CI shared with others); cleared when it is retried.',
  },
  {
    name: 'ci_heal_key',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'ci-heal',
    description: 'The failure signature key behind `ci_heal_fix`.',
  },
  {
    name: 'ci_heal_retried',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'ci-heal',
    description:
      'Comma-separated signature keys this task was already retried for after a fix task; each is retried once.',
  },
  {
    name: 'ci_wait_sha',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'The tip whose required CI checks were first seen missing or failed to start (see `ci_wait_at`).',
  },
  {
    name: 'ci_wait_at',
    scope: T,
    type: 'number',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description:
      'Epoch milliseconds when that wait began; `ci.start_wait_minutes` later the task shows "CI did not run".',
  },
  {
    name: 'ci_no_run',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'The tip CI did not run on, after the wait; `none` once checks appeared. Shown under NEEDS YOU.',
  },
  {
    name: 'ci_seen',
    scope: T,
    type: 'string',
    owner: 'dispatcher',
    writtenBy: 'merge',
    description: 'The tip for which "no checks configured" was already noted.',
  },
];

export const FIELD_NAMES: ReadonlySet<string> = new Set(FIELDS.map((f) => f.name));

/** The registry entry of a field, or undefined when it is not registered. */
export const fieldSpec = (name: string): FieldSpec | undefined => FIELDS.find((f) => f.name === name);

/** Every type of record in `.dispatcher/events.jsonl`, with what it means. */
export const EVENT_SPECS = {
  eligible: 'A task became eligible to start (first time seen).',
  status: 'A task changed status (`from`, `to`).',
  done: 'A task finished (`why`, `via`, plus merge stats).',
  sent_back: 'A task went back to the builder (`reason`, `round`).',
  ci_verdict:
    'A task blocked at the CI round limit got a verdict on its red CI (`verdict`, `why`, `signatures`, `base`, `other_prs`, `file_in_diff`, `flipped`); log only.',
  ci_heal_rerun:
    'A red PR with an infra or flaky verdict had its failed jobs re-run without counting a CI round (`verdict`, `why`, `checks`, `rerun`).',
  ci_heal_fix_filed:
    'A fix task was filed for a red-CI failure signature shared with the base or other PRs (`signature`, `for`, `mode`).',
  ci_heal_fix_refused: "A fix task's pull request was refused by the diff scan or the path limits (`refusals`).",
  ci_heal_waiting:
    'A red PR was blocked on the fix task for its failure (`signature`, `fix`) without counting a CI round.',
  ci_heal_retry: 'A task waiting on a finished fix task was put back to todo once (`signature`, `fix`).',
  ci_format_round:
    'A red PR failing only on formatting was sent back with the formatter diff (`free` 1 for the free first round, `round`).',
  review_recovered:
    'A stuck rejected review (no agent working on it) was sent back for rework (`round`, `limit`, `sha`).',
  builder_started: 'A builder started (`round`, `reason`).',
  scout_started: 'A scout started.',
  review_started: 'A reviewer started (`round`, `sha`).',
  resolver_started: 'A conflict resolver started (`files`, `round`).',
  planner_started: 'A project planner started.',
  auditor_started: 'An auditor started (`lens`).',
  conflict: 'The PR conflicts with the base (`round`, `files`).',
  synced: 'The base branch was merged into the task branch.',
  journal_applied: 'Entries of an agent journal were applied (`entries`).',
  journal_dropped: 'Entries of an agent journal were dropped (`entries`, `reasons`).',
  task_edit_reverted: 'An agent edit of a task file was reverted (`fields`, `role`).',
  builder_finished: 'A builder run ended, with usage.',
  reviewer_finished: 'A reviewer run ended, with usage.',
  scout_finished: 'A scout run ended, with usage.',
  resolver_finished: 'A resolver run ended, with usage.',
  planner_finished: 'A planner run ended, with usage.',
  auditor_finished: 'An auditor run ended, with usage (`outcome`, `timed_out`).',
  auditor_timeout: 'An auditor ran past `auditor.max_minutes` and was stopped (`minutes`).',
  auditor_retry: 'An auditor ended on a transient failure and the task was put back for another run (`kind`, `retry`).',
  gardener_started: 'A gardener run started (`repo`, `directory`).',
  gardener_finished:
    'A gardener run ended, with usage (`outcome`: committed, nothing, rejected, failed or blocked; `reason` when blocked).',
  gardener_pr_expired:
    'A gardener pull request still open after `gardener.pr_timeout_days` was closed and its directory marked as handled (`pr`, `directory`).',
  gardener_recovered: 'A gardener run interrupted by a dispatcher restart was cleaned up and started again (`pid`).',
  cmd: 'A command the dispatcher ran and waited for (`kind`, `ms`, `ok`, `start`, `pass`; `task` is the task it was for, null when shared). Timing for the wait report.',
  pass: 'One scheduling pass ended (`pass`, `start`, `end`, `ms`, `slots_free`, `slots_max`, `max_beat_gap_ms`).',
  worker_finished: 'Legacy name of `builder_finished`; still read by metrics.',
} as const;

export type EventType = keyof typeof EVENT_SPECS;
export const EVENT_TYPES = Object.keys(EVENT_SPECS) as EventType[];
