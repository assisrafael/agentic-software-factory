import type { Config } from './types.ts';

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

/** Values used for any key missing from config.yml. */
export const DEFAULTS: Omit<Config, 'warnings'> = {
  dispatcher: {
    poll_interval_minutes: 1,
    max_parallel_workers: 3,
    stale_doing_hours: 2,
    paused: false,
    command_timeout_seconds: 120,
    max_pass_failures: 10,
    exit_when_idle: false,
  },
  git: { branch_prefix: 'task/', worktree_dir: '.worktrees', open_pr: true, draft_pr: false, base_branch: null },
  recovery: { enabled: true, max_retries: 3, backoff_minutes: 10, breaker_failures: 3, breaker_minutes: 30 },
  merge: {
    mode: 'auto',
    rereview: 'overlap',
    rereview_paths: ['packages/*/src/**'],
    max_attempts: 3,
    max_conflict_rounds: 5,
    pr_label: 'approved',
    pr_label_hold: 'do-not-merge',
    pr_label_human: 'needs-human-merge',
    protected_paths: [
      '.github/**',
      '.githooks/**',
      'package.json',
      'pnpm-lock.yaml',
      '**/CODEOWNERS',
      '.oxlintrc.json',
    ],
    pr_method: 'squash',
  },
  human: { check_timeout_seconds: 20 },
  planner: { model: null, effort: null, max_minutes: 20 },
  resolver: { model: null, effort: null, max_minutes: 20 },
  scheduler: {
    overlap: 'serialize',
    scout: true,
    max_parallel_scouts: 2,
    scout_minutes: 5,
    scout_model: null,
    scout_effort: null,
    ignore: ['**/dist/**'],
  },
  ci: { max_rounds: 3 },
  reviewer: {
    enabled: true,
    max_parallel_reviewers: 2,
    max_rework_rounds: 2,
    max_review_minutes: 30,
    run_checks: true,
    model: null,
    effort: null,
  },
  workers: {
    run_tests: true,
    on_ambiguity: 'assume',
    max_task_hours: 4,
    claude_command: 'claude',
    model: null,
    effort: null,
    permission_mode: 'auto',
    allowed_tools: null,
  },
};
