// What `node dist/view.mjs json` prints (buildView in the view source), plus the
// pane's own transient state.
export type ViewRow = {
  name: string
  project: string // project id, '' = ad hoc
  status: string
  /** the stage column: 'you' for a ready human task, else the status */
  stage: string
  /** 'human' | 'agent' */
  assignee: string
  rank: number
  verdict: string
  /** '' | 'conflicts' | 'resolving': an approved task whose PR GitHub reports as conflicting */
  conflict: string
  merge: string
  /** effective overlap mode: 'serialize' | 'off' */
  overlap: string
  unmet: string
  last: string
  info: string // the task's state as one line
  stats: string // "6t 196k/3k", '' = none
  /** why a blocked task is blocked; '' otherwise */
  blockedReason?: string
  workSeconds: number
}

/** What `node src/view.ts task <name>` and `project <id or name>` print (src/view.ts taskDetail, projectDetail). */
export type DetailView =
  | {
      kind: 'task' | 'project'
      name: string
      title: string
      project: string // project id, '' = ad hoc
      frontmatter: Record<string, string>
      body: string // markdown after the frontmatter, cut at 200 KB
      updated: number // file mtime, ms
      canDone?: boolean // tasks: show DONE (open human task, dependencies done)
      waitsFor?: string[] // tasks: why a todo task is not running (dependencies, overlap, paused project)
      checkFailing?: string // tasks: output of a failing `check:`, '' = none
      records?: { kind: 'assumption' | 'decision'; ts: string; text: string }[] // tasks: Log assumptions and decisions
      timeline?: { at: number; source: 'event' | 'log'; text: string; minor?: boolean }[] // tasks: Log and events, oldest first
      facts?: {
        reason: string
        detail: string
        rounds: { rework: number; ci: number; conflict: number }
        retries: number
        tokens: number
        cost: number | null
        lastRun: string
        chip?: string // `review · awaiting review`
        problem?: string // the one problem line, '' = none
        reviewNote?: string // `latest review failed (round 1 approved earlier)`, '' = none
        review?: { round: number | null; verdict: string; findings: { severity: string; where: string; text: string }[] } | null
        runs?: { role: string; round?: number; tokens: number; cost: number | null; secs?: number | null }[]
      } // tasks: the facts row
      actions?: string[] // tasks: overlay buttons that apply (retry, review, resolve, cancel, pr, lastrun)
      projectActions?: string[] // projects: actions that apply to its status (approve, resume, pause, close)
    }
  | { error: string }

export type PlanLimit = {
  kind: string // 'five_hour' | 'seven_day' | another window the account reports
  percentUsed: number // 0 to 100
  resetsAt: string // ISO 8601, '' = unknown
}

export type ViewProject = {
  id: string // '' = the ad hoc tasks
  name: string
  status: string // active | paused | done | cancelled
  priority: string
  planning: string // age of the running planner, '' when none
  workSeconds: number // work time of all its tasks (how long a closed project took)
  counts: { total: number; doing: number; review: number; blocked: number; todo: number; done: number; cancelled: number }
  /** the text of the plan's Goal and Milestones sections, unparsed; '' when there is no plan or section */
  goal: string
  milestones: string
  /** dollars spent, the project's max_usd (null = none), and the spend per day (buildView's projects[].cost) */
  cost?: { usd: number; maxUsd: number | null; tokens?: number; maxTokens?: number | null; share: number | null; perDay: { day: string; usd: number }[] }
  /** the project's estimate (buildView's projects[].estimate); absent or null when it could not be computed */
  estimate?: EstimateSummary | null
}

/** An estimate as raw numbers (seconds, usd) for the sidebar to format. */
export type EstimateSummary = {
  noData: boolean // fewer than 3 finished tasks: no numbers
  timeSeconds: { optimistic: number; pessimistic: number } | null // null: no data, or the project is paused or done
  usd: { optimistic: number; pessimistic: number } | null
  stoppedByBudget: boolean
  needsPeople: boolean // people must act first
  waits: number
}

/** A PR a reviewer approved that waits for a person to merge it (buildView's heldPrs). */
export type AttentionItem = {
  text: string
  action: 'merge' | 'review' | 'close' | 'do' | 'unblock' | 'resume' | 'dispatcher'
  kind: 'task' | 'project' | ''
  target: string
  pr: string
  id: string
  prNumber: string
  title: string
}
export type HeldPr = {
  task: string
  project: string
  pr: string
  ci: string
  verdict: string
  why: string
  paths?: unknown
  /** the merge was released to the dispatcher */
  queued: boolean
}

/** buildView's weekly: the latest weeks and cost per project per week (aligned with weeks) */
export type WeeklyView = {
  weeks: { week: string; done: number; merged: number; usd: number; firstPass: number; firstPassRate: number }[]
  costPerProject: { project: string; usd: number[] }[]
}

export type DispatcherView = {
  // 'ok': the view was read. 'none': not the monorepo root. 'error': it failed.
  state: 'ok' | 'none' | 'error'
  message: string
  at: number
  running: boolean
  paused: boolean
  heartbeatAge: number
  maxAgents: string
  builders: number
  reviewers: number
  /** running agent processes per kind, and in all (the slots in use) */
  agents: { total: number; builders: number; reviewers: number; scouts: number; resolvers: number; planners: number }
  counts: { total: number; doing: number; review: number; blocked: number; todo: number; done: number; cancelled: number }
  /** open (and discussed) and parked ideas; absent in older view data */
  ideas?: { open: number; parked: number }
  projects: ViewProject[]
  /** the estimate for all pending tasks; null when it could not be computed */
  estimate?: { all: EstimateSummary; projects: Record<string, EstimateSummary> } | null
  rows: ViewRow[]
  heldPrs: HeldPr[]
  /** open gardener pull requests waiting for a person */
  gardenerPrs?: { task: string; pr: string }[]
  weekly?: WeeklyView
  attention: string[]
  /** the same lines, each with the action it asks for and what opens it */
  attentionItems: AttentionItem[]
  notes: string[]
  logTail: string[]
  totals: string
  // The plan's rate-limit windows from the last API response of this session (the pane's own, not view.mjs's)
  limits: PlanLimit[]
  /** until when new agents are held for the usage limit ('14:05 UTC'), '' when not; from view.mjs */
  usageHold?: string
  /** memory and CPU of the box the factory runs in (a container's own limit); absent when unreadable */
  box?: { memUsedMb: number; memTotalMb: number; load: number; cpus: number; minFreeMb: number; diskFreeMb?: number | null } | null
  /** thresholds of the status line (`status_line:` in config.yml); absent without a factory reading, where the defaults apply */
  statusLine?: { diskWarnMb: number; diskAlertMb: number; usage7dPct: number }
  // The pane's own: a transient message, a stop waiting for its second press, the closed-projects toggle.
  notice: string
  /** one entry per task and kind (newest event only), newest first; `message` has no age, `at` is the event time (ms); the task id opens its overlay */
  alerts: { task: string; kind: string; message: string; at: number }[]
  stale: string // why the last poll failed while the previous view is still shown; '' when fresh
  confirm: '' | 'x'
  /** the held PR whose MERGE waits for its second press, and the last answer per task */
  mergeConfirm: string
  mergeNotice: Record<string, string>
  /** the project open in the Projects tab, by id; '' = none */
  selectedProject: string
  /** the project action waiting for a second press (done, cancel), '' when none */
  projectConfirm: string
  /** the answer or refusal of the last project action */
  projectNotice: string
  showAllAttention: boolean
  /** the selected sidebar tab; kept for the session, Overview after a restart */
  tab: 'overview' | 'projects' | 'metrics'
}

/** The details overlay (pane `task-view`): the task or project the person opened from the sidebar. */
export type TaskViewState = {
  open: boolean
  kind: 'task' | 'project'
  name: string // what was asked for: a task name or a project id
  /** the last good read; null until the first one */
  detail: Extract<DetailView, { kind: 'task' | 'project' }> | null
  /** the view's last error, '' when the last read worked */
  error: string
  /** true once a read failed after one had worked: the item is gone */
  gone: boolean
  /** the DONE button waits for a second press */
  confirmDone: boolean
  /** the CANCEL button waits for a second press */
  confirmCancel: boolean
  /** the project action (approve, pause, resume, close) waiting for a second press, or '' */
  confirmProject: string
  /** the priority or merge button (`field:value`) waiting for a second press, or '' */
  confirmField: string
  /** what the last overlay action answered */
  actionNotice: string
  /** the Trace section: '' = not asked for, else the text (or the error) of \`view trace\` */
  trace: string
  traceOpen: boolean
  /** the Timeline shows routine records too */
  showTimeline: boolean
  showAllTimeline: boolean
}

declare module 'claude-code' {
  interface PluginState {
    sf: { view: Shaped<DispatcherView>; taskView: Shaped<TaskViewState> }
  }
}
