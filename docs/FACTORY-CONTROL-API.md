# Factory control server API

The factory control server is a small local HTTP server that lets the control app (and other tools) read the factory's state. It serves reads, streams and a few **write** routes that control the dispatcher. The machine-readable shape of every JSON response is in [factory-control-api.schema.json](factory-control-api.schema.json); a test (`packages/sf/test/server-schema.test.ts`) fetches each route from a running server and fails when a response no longer matches the schema.

## Running it in the box

The server runs inside the box, next to the dispatcher, and reads the same factory folder. Start it from the built engine:

```bash
FACTORY_SERVER_TOKEN=<secret> node packages/sf/dist/server.mjs
```

| Setting | Default | Meaning |
|---|---|---|
| `FACTORY_SERVER_TOKEN` | none, required | The shared secret every request must carry. Without it the server prints an error and exits with code 1. |
| `FACTORY_SERVER_PORT` | `8787` | The port to listen on, a whole number from 0 to 65535 (0 picks a free port). |
| `FACTORY_SERVER_HOST` | `0.0.0.0` | The address to bind inside the box. |

On start it prints `sf server listening on <host>:<port> (api v1)`. If the port is taken it prints an error and exits with code 1.

Quick check from inside the box:

```bash
curl -H "Authorization: Bearer $FACTORY_SERVER_TOKEN" http://127.0.0.1:8787/v1/health
```

## Security model

- **Token.** Every request, including unknown routes, must send `Authorization: Bearer <token>`. A missing or wrong token gets `401` and no data. The token is compared in constant time and never echoed in a response. Pick a long random secret and keep it out of the repository.
- **Loopback-only publishing.** The server binds `0.0.0.0` inside the box because the box's network is not the host's. Publish the port on the host's loopback address only (for example `127.0.0.1:8787:8787`), never on a public interface. The token is a second layer, not a substitute.
- **No transport encryption.** The traffic is plain HTTP on the loopback; do not forward the port over an untrusted network.
- **Writes.** Only the routes marked write (dispatcher, task, project and session routes) are `POST` and change anything; every other route is `GET`. A wrong method gets `405`. Detail names are looked up among the tasks and projects the engine already lists and are never turned into file paths, so a name such as `../secret` is "not found". Unexpected errors give a generic `500` without details.

## Versioning

All routes sit under `/v1`. Within v1 the server may add fields to a response and add routes; it does not remove or rename fields or change their type. A breaking change gets a new prefix (`/v2`) served beside the old one. `GET /v1/health` reports the version in `api_version`. Clients must ignore fields they do not know.

## Errors

Every error is JSON with the same shape:

```json
{ "error": "not_found", "message": "unknown task" }
```

| Status | `error` | When |
|---|---|---|
| 401 | `unauthorized` | Missing or wrong token (also sets `WWW-Authenticate: Bearer`). |
| 404 | `not_found` | Unknown route, or an unknown project or task name. |
| 405 | `method_not_allowed` | A method the route does not accept (the `Allow` header lists the allowed ones). |
| 409 | `refused` | A write the engine refuses, for example resuming or stopping a dispatcher that is not running; `message` says why. |
| 500 | `internal_error` | An unexpected failure; the message is always generic. |

## Routes

All JSON responses are sent with `Content-Type: application/json` and `Cache-Control: no-store`. "Schema" names the definition in the schema file.

| Route | Returns | Schema |
|---|---|---|
| `GET /v1/health` | `{ "status": "ok", "server": "sf-engine", "api_version": "v1" }` | `health` |
| `GET /v1/dashboard` | The dashboard snapshot, the same as `view json`: dispatcher state (`running`, `paused`, `heartbeatAge`, `box`, `usageLimits`), `counts`, `agents`, `projects` (with `counts` and `cost`), `rows` (one per task), `heldPrs`, `weekly`, `attention` and `attentionItems`, `notes`, `logTail`, `totals`. | `dashboard` |
| `GET /v1/graph` | `{ "nodes": [...], "edges": [...], "computedAt": "<ISO time>" }`: projects, tasks and their links, computed fresh. A node has `id` (`<type>:<key>`), `type` and `label`; an edge has `from`, `to`, `type` and, when set, `dangling` or `computed`. | `graph` |
| `GET /v1/projects` | `{ "projects": [{ "id", "name", "title", "status", "priority" }] }` | `projectList` |
| `GET /v1/tasks` | `{ "tasks": [{ "name", "title", "project", "status" }] }`; `project` is the project id, empty for an ad hoc task. | `taskList` |
| `GET /v1/projects/{id}` | One project by id or folder name: `kind` (`project`), `name`, `title`, `project`, `frontmatter`, `body`, `updated` (file time in ms) and `projectActions`. | `detail` |
| `GET /v1/tasks/{name}` | One task by full name or unique prefix (such as `APP-0010`): the same fields as a project plus `canDone`, `phase`, `waitsFor`, `checkFailing`, `records`, `timeline`, `facts` and `actions`. An ambiguous prefix is "not found". | `detail` |

The body of a detail is cut at 200 KB.

## Streams

Two routes send [server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html) (`Content-Type: text/event-stream`). They need the same token, end when the client disconnects, and send a comment line `: keep-alive` every 15 seconds while idle. A comment line starts with `:` and carries no data. A stream does not replay missed events: after a reconnect, refetch what you show.

### `GET /v1/log/stream`

The dispatcher log. On connect it sends the latest 200 lines, then each new line as it is written (the file is followed again from the start if it is rotated).

```text
event: log
data: {"line":"2026-12-07 22:10 dispatcher started"}
```

### `GET /v1/events`

Change events, so the app knows what to refetch. The server checks the task, project and event files about once a second. When anything changed, it sends `{"kind":"dashboard"}` (refetch `/v1/dashboard`), plus one event per changed task or project with its name:

```text
event: change
data: {"kind":"dashboard"}

event: change
data: {"kind":"task","name":"APP-0010-document-the-server-api-and-how-to-run-it-in-the"}
```

`kind` is `dashboard`, `task` (refetch `/v1/tasks/{name}`) or `project` (refetch `/v1/projects/{name}`, where `name` is the project's folder name).

## Write routes

Write routes use `POST` (the dispatcher routes with no body, the task routes below with a JSON body), need the same token (without it: `401` and nothing changes) and run the same actions as the sidebar commands. Starting the dispatcher is done in the box through the container control, so the server only reports whether it runs.

| Route | Kind | Does | Schema |
|---|---|---|---|
| `GET /v1/dispatcher` | read | `{ "running", "paused", "heartbeatAge" }`: whether the dispatcher's heartbeat is fresh, whether `dispatcher.paused` is set, and the heartbeat age in seconds (-1 if none). | `dispatcherState` |
| `POST /v1/dispatcher/pause` | **write** | Sets `dispatcher.paused: true`: running agents finish, no new ones start. | `dispatcherAction` |
| `POST /v1/dispatcher/resume` | **write** | Sets `dispatcher.paused: false`. Refused (`409`) when the dispatcher is not running. | `dispatcherAction` |
| `POST /v1/dispatcher/stop` | **write** | Asks the dispatcher to stop (honored within about 15 seconds); running agents keep going. Refused (`409`) when it is not running. | `dispatcherAction` |

A successful write returns `{ "ok": true, "message": "<what the engine said>", "state": { ... } }`; a refusal returns the error shape with `error: "refused"` and the engine's message.

### Task writes

Both take a JSON object whose values are all strings; an unknown field, a non-string value, a missing required field or a body over 64 KB gives `400` (or `413`) with `error: "invalid_request"` and changes nothing. They run the same engine commands as the command line (`task add`, `task set`), so every refusal comes back as `409` with `error: "refused"` and the engine's own message, and nothing is written. Values are passed as single arguments, never through a shell: a value such as `--project=X` is plain text.

| Route | Kind | Does | Schema |
|---|---|---|---|
| `POST /v1/tasks` | **write** | Adds a task. Body: `title` (required), `goal`, `details`, `acceptance`, `project` (a project name or id; omit for an ad hoc task), `priority` (ad hoc only), `overlap`, `merge`. Returns `{ "ok": true, "message", "task": "<new task name>" }`. | `taskAdded` |
| `POST /v1/set-field` | **write** | Sets a field. Body: `kind` (`task` or `project`), `name`, `field` (`priority` or `merge`), `value`. Refused when the task has a live agent or the value is not allowed. Returns `{ "ok": true, "message" }`. | `fieldSet` |

### Project writes

Same rules as the task writes: token required, JSON body checked first (`400`), and every refusal of the engine (a project with that name or id exists, a draft with open questions, a project with a live agent or unfinished tasks, a wrong status) comes back as `409` with `error: "refused"` and the engine's own message, changing nothing.

| Route | Kind | Does | Schema |
|---|---|---|---|
| `POST /v1/projects` | **write** | Drafts a project (`project draft`). Body: `name` (lowercase kebab-case), `id` (2 to 6 capital letters), both required; `priority`, `goal`. Returns `{ "ok": true, "message", "project": "<id>" }`. | `projectDrafted` |
| `POST /v1/projects/{id}/{action}` | **write** | Runs a project action by id or name, no body. `action` is `approve`, `pause`, `resume`, `cancel` or `done` (`close` is the same as `done`). Unknown project or action: `404`. Returns `{ "ok": true, "message" }`. | `fieldSet` |

### Task actions

Token required, no body. The action is the same as the matching command; a refusal of the engine (a task with a live agent, a task that is not blocked, a human task whose dependencies are not done, a finished task) comes back as `409` with `error: "refused"` and the engine's own message, changing nothing.

| Route | Kind | Does | Schema |
|---|---|---|---|
| `POST /v1/tasks/{name}/{action}` | **write** | Runs a task action by task name. `action` is `retry` (a blocked task back to todo), `cancel` or `done` (closes a human task). Unknown task or action: `404`. Returns `{ "ok": true, "message" }`. | `fieldSet` |

## Claude Code sessions

Headless Claude Code sessions, run in the factory folder by the session manager (at most 2 at once, each ended after 30 minutes). All routes need the token. Session `state` is `running`, `exited`, `stopped`, `timeout` or `failed`. A session info is `{ "id", "state", "exitCode", "events" (count), "startedAt" (ms, or null) }`.

| Route                             | Kind      | Does                                                                                                                                                                                                                                                                         | Schema           |
| --------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `GET /v1/sessions`                | read      | `{ "sessions": [info] }`                                                                                                                                                                                                                                                     | `sessionList`    |
| `POST /v1/sessions`               | **write** | Starts a session. Body: `prompt` (required), `flow` (`project` starts `/sf:project:plan <prompt>`, `task` starts `/sf:task:add <prompt>`; omit it to send the prompt as is). Returns `{ "ok": true, "session": info }`. At the limit: `409` `refused` ("Too many sessions"). | `sessionStarted` |
| `GET /v1/sessions/{id}`           | read      | One session's info. Unknown id: `404`.                                                                                                                                                                                                                                       | `sessionInfo`    |
| `POST /v1/sessions/{id}/messages` | **write** | Sends a message. Body: `{ "text" }`. Refused (`409`) when the session is not running.                                                                                                                                                                                        | `sessionStarted` |
| `POST /v1/sessions/{id}/stop`     | **write** | Stops the session. Refused (`409`) when it is not running.                                                                                                                                                                                                                   | `sessionStarted` |
| `GET /v1/sessions/{id}/questions` | read      | `{ "questions": [pending question] }`: questions Claude asked that are not answered yet.                                                                                                                                                                                     | `sessionQuestions` |
| `POST /v1/sessions/{id}/questions/{qid}/answer` | **write** | Answers a pending question. Body: `{ "answers": [...] }`, one entry per question: an option label, a list of labels (only when the question allows several) or free text. Unknown or already answered question: `404`; wrong shape: `400`; session not running: `409`. | `sessionStarted` |
| `GET /v1/sessions/{id}/files` | read | `{ "files": [path] }`: project and task files the session created or changed, below. | `sessionFiles` |
| `GET /v1/sessions/{id}/files/content` | read | Query `path`: `{ "path", "content" }` of one of those files. Not allowed: `400`; not created by the session: `404`. | `sessionFile` |
| `GET /v1/sessions/{id}/events`    | stream    | The session's events (server-sent events), below.                                                                                                                                                                                                                            | none             |

### Files a session created

Read-only. `GET /v1/sessions/{id}/files` returns `{ "files": ["projects/<name>/project.md", ...] }`: the project and task files (`.md` under `projects/` and `tasks/` of the factory folder) the session created or changed, found by comparing a listing taken when it started with the current one and by the paths its write tool calls named. `GET /v1/sessions/{id}/files/content?path=<one of those paths>` returns `{ "path", "content" }`. A path that is absolute, uses `..` or backslashes, is outside `projects/` and `tasks/` or is not a `.md` file gives `400` (`invalid_request`); an allowed path the session did not create or change gives `404`; an unknown session gives `404`. Schemas: `sessionFiles`, `sessionFile`.

### Questions

When Claude asks the user a question with options (the planning and add-task flows do), the event stream carries, right after the program's own event, a `session` event whose `event` is `{ "type": "question", "id", "questions": [{ "question", "header"?, "options": [{ "label", "description"? }], "multiple" }] }`; `id` is what the answer route takes. Answering sends the choice back to the program as the question's result and adds `{ "type": "question_answered", "id", "answers" }` to the stream. A question stays pending until answered: the session info lists it in `pendingQuestions`, it is replayed to a reconnecting client like any event, and `GET /v1/sessions/{id}/questions` lists it.

### `GET /v1/sessions/{id}/events`

Sends every event of the session from the start, then each new one as it happens. Each is `event: session` with `id: <seq>` and data `{ "seq", "at", "dir": "in" | "out" | "err", "event" }` (`event` is the program's stream-json event, or text). When the session ends it sends `event: end` (data: the session info) and closes. To reconnect without loss or repeats, send the last `id` you received as the `Last-Event-ID` header (or `?after=<id>`): the server replays only later events. The same events stay readable after the session ends.
