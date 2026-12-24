type Nullable<T> = T | null;

export interface Config {
  dispatcher: {
    poll_interval_minutes: number;
    max_parallel_workers: number;
    stale_doing_hours: number;
    freeze_gap_minutes: number;
    paused: boolean;
    command_timeout_seconds: number;
    min_free_mb: number;
    max_pass_failures: number;
    exit_when_idle: boolean;
    max_network_calls: number;
    max_heavy_commands: number;
  };
  git: {
    branch_prefix: string;
    worktree_dir: string;
    open_pr: boolean;
    draft_pr: boolean;
    base_branch: Nullable<string>;
  };
  recovery: {
    enabled: boolean;
    max_retries: number;
    backoff_minutes: number;
    breaker_failures: number;
    breaker_minutes: number;
    /** Merge the base branch into the branch before a rework builder starts. */
    sync_base_before_rework: boolean;
    /** Healing of red CI: `mode` propose|auto, `daily_limit` of actions per day, `max_reruns` free re-runs per commit. */
    ci_heal: { enabled: boolean; mode: string; daily_limit: number; max_reruns: number };
  };
  merge: {
    mode: string;
    rereview: string;
    rereview_paths: string[];
    max_attempts: number;
    max_conflict_rounds: number;
    pr_label: string;
    pr_label_hold: string;
    pr_label_human: string;
    protected_paths: string[];
    pr_method: string;
  };
  /** Forge hosts besides GitHub. `forgejo` maps the API address the engine calls to the web address shown to people. */
  forge: { forgejo: Record<string, string> };
  /** Whose PR comments may steer a builder: `collaborators` (write access or more), `any`, or a list of logins. */
  feedback: { authors: string | string[] };
  /** Issue import from a tracker: off unless `enabled`. Issues carrying `label` are imported, from `authors` only (as `feedback.authors`); `status_labels` and `priority_labels` map a status / priority to the label that shows it. */
  tracker: {
    enabled: boolean;
    label: string;
    authors: string | string[];
    status_labels: Record<'todo' | 'doing' | 'review' | 'done' | 'blocked', string>;
    priority_labels: Record<'low' | 'medium' | 'high' | 'critical', string>;
  };
  /** `required_checks`: check names that must have run and passed on the tip before a PR is green (empty = any present check); `start_wait_minutes`: how long a required check may stay absent before "CI did not run" is shown. */
  ci: { max_rounds: number; required_checks: string[]; start_wait_minutes: number };
  /** The quality report: `gating_workflows` are the CI workflows whose red run flags a merged PR; others are informational. */
  quality: { gating_workflows: string[] };
  /** Syncing the factory folder to git: `mode` off|commit|push, every `interval_minutes`, only the listed `paths`; the commit author is `author_name`/`author_email` (null = git's identity). */
  control_sync: {
    mode: string;
    interval_minutes: number;
    paths: string[];
    author_name: Nullable<string>;
    author_email: Nullable<string>;
  };
  /** Per repo (key: folder name under `.repos/`, or `.` for the workspace): a shell command run in a new worktree. */
  setup: Record<string, string>;
  /** Per repo: shell commands run in the worktree after the builder's result and before the push. */
  fixups: Record<string, string[]>;
  /** Token budget per project: input+output tokens of its agent runs (cache reads and writes excluded) and `default_max_usd` caps their dollar cost; null = unlimited. */
  budget: {
    default_max_tokens: Nullable<number>;
    default_max_usd: Nullable<number>;
    /** While weekly (7-day) plan usage is at or above this percentage, no new agent starts for tasks below high priority; null = off. */
    weekly_usage_guard_pct: Nullable<number>;
  };
  /** Housekeeping of `.dispatcher/`: logs of finished tasks older than `logs_days` are removed; `events.jsonl` over `events_max_mb` is archived. */
  /** The sidebar status line: gauges show only in alert. Free disk below `disk_warn_mb` (red below `disk_alert_mb`), 7-day plan usage above `usage_7d_pct`. */
  status_line: { disk_warn_mb: number; disk_alert_mb: number; usage_7d_pct: number };
  retention: {
    logs_days: number;
    events_max_mb: number;
    /** Sweep stale `sf-*`-style entries of the temp dir (see `sweepTmp`). */
    tmp_sweep: boolean;
    tmp_sweep_hours: number;
    tmp_sweep_patterns: string[];
  };
  human: { check_timeout_seconds: number; check_allow: string[] };
  planner: { model: Nullable<string>; effort: Nullable<string>; max_minutes: number };
  resolver: { model: Nullable<string>; effort: Nullable<string>; max_minutes: number };
  scheduler: {
    overlap: string;
    scout: boolean;
    max_parallel_scouts: number;
    scout_minutes: number;
    scout_model: Nullable<string>;
    scout_effort: Nullable<string>;
    ignore: string[];
    soft_paths: string[];
  };
  reviewer: {
    enabled: boolean;
    max_parallel_reviewers: number;
    max_rework_rounds: number;
    max_review_minutes: number;
    run_checks: 'always' | 'when_no_ci' | 'never';
    model: Nullable<string>;
    effort: Nullable<string>;
  };
  auditor: { model: Nullable<string>; effort: Nullable<string>; max_minutes: number; max_parallel_auditors: number };
  /** The gardener: small upkeep pull requests. `tools` and `forbidden_paths` map a repo folder name to its commands / globs. */
  gardener: {
    model: Nullable<string>;
    effort: Nullable<string>;
    max_tokens: number;
    max_files: number;
    max_changed_lines: number;
    pr_timeout_days: number;
    tools: Record<string, string[]>;
    forbidden_paths: Record<string, string[]>;
    /** Per repo, commands (build, tests, lint) that must pass on a gardener change before it is published. */
    checks: Record<string, string[]>;
    /** Per repo, a command that prints per-file coverage as JSON ({"file": percent}); remaining files must not drop. */
    coverage: Record<string, string[]>;
  };
  workers: {
    run_tests: boolean;
    on_ambiguity: string;
    max_task_hours: number;
    max_parallel_builders: Nullable<number>;
    claude_command: string;
    model: Nullable<string>;
    effort: Nullable<string>;
    permission_mode: string;
    allowed_tools: Nullable<string[]>;
  };
  /** Set by loadConfig only when the file exists and is read; absent when defaults are returned. */
  warnings?: string[];
}
