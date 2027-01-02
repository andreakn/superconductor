# Superconductor's HTTP API (Offstage)

Offstage is the small web server a running Superconductor serves for remote access (`src/main/core/remote.ts`). Its
phone page and desktop layout use the API below, and so can a script, another agent, or the CLI in
[`scripts/sc.mjs`](#the-cli-scriptsscmjs). There is no separate server for scripts: a script pairs as a device, as a
phone does, and gets what a paired device gets.

Whoever is paired can drive the agents, and the agents run commands on that machine. Pair only what you trust, and
revoke what you no longer use.

## Turning it on and pairing

1. **Configure → System → Remote access**: pick what to listen on and the port (default 7744).
   - **Tailscale**: the machine's Tailscale address, `http://100.x.y.z:7744/`. Traffic is encrypted between your devices.
   - **Local network**: the machine's LAN address, `http://192.168.x.y:7744/`. This is plain HTTP, so the token can be read on that network.
   - **Ether**: a relay you deploy (see `ether/README.md`). The address is the relay's HTTPS URL with the channel's path, e.g. `https://relay.example.workers.dev/c/<channel>/`. Every API path below is relative to that URL, so keep its path.
2. **Pair a device** in the same panel shows a 6-digit code. It is valid for 5 minutes and allows 5 tries, and a new code replaces the old one.
3. Exchange the code for a token:

   ```sh
   curl -si -X POST http://100.64.0.1:7744/api/pair \
     -H 'content-type: application/json' -H 'x-superconductor: 1' \
     -d '{"code":"123456","name":"build box"}'
   # HTTP/1.1 200 OK
   # set-cookie: sc_remote=<token>; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000
   # {"ok":true}
   ```

   The token comes back only in `Set-Cookie` (`sc_remote=<token>`), once. Superconductor keeps only its sha256, so
   keep the token: it is the device's password. `name` (up to 60 characters) is how the device is listed.

Then, on every request:

- **Auth**: `Authorization: Bearer <token>`. The `sc_remote` cookie works too; browsers use it.
- **Every non-GET request** needs `x-superconductor: 1`. Without it the answer is `403 {"error":"Forbidden."}`. A
  cross-site form or image cannot send that header, so another site cannot make a browser act.
- Bodies are JSON (`content-type: application/json`), up to 200 KB (`/api/invoke`: 64 MB, for attachments).

**Revoking**: Configure → System → Remote access lists the paired devices with when each was last seen, and
**Revoke** beside each. A revoked token gets `401` at once.

## Errors

Every error is JSON, `{"error": "<a sentence for a person>"}`:

| Status | When |
| --- | --- |
| 400 | The body is wrong (a missing title, an unknown repo or size, too long). |
| 401 | `Not paired.`: no token, or one that was revoked. `/api/pair` also answers 401 for a wrong or expired code. |
| 403 | `Forbidden.`: a non-GET request without `x-superconductor: 1`, or (Ether) a request that did not come through the relay. `/api/invoke` answers 403 for a channel that is not on the allow-list. |
| 404 | No such route, chat or feature, or this instance does not offer it. |
| 405 | The route exists, but not for this method. |
| 409 | A wish or feature action that cannot be done now (taken by someone else, nothing to merge). |
| 429 | `/api/pair` after too many wrong codes from one caller: `{"error":"Too many wrong codes: try again in N s.","retryMs":N}`. |
| 500 | `/api/invoke`: the channel's handler threw, or its arguments did not match its schema (`Refused: bad arguments (argument 1): …`). |
| 502 | GitHub failed (adding a wish, reading the auditions). |

## Endpoints

All paths are relative to the address (on Ether, to the relay URL with its path). Every one needs a paired device except `POST /api/pair`.

### `GET /api/overview[?hall=<id>]`

What Offstage's home screen lists: the live features and their chats, in one hall (by default the one the desktop shows).

```jsonc
{
  "label": "Superconductor on studio", "host": "studio", "device": "build box",
  "look": { "scheme": "ember", "theme": "system" },
  "features": [{ "id": "f-…", "name": "rap-god", "title": "A documented API", "status": "review", "pane": "features",
                 "prs": [{ "repo": "superconductor", "state": "OPEN", "checks": "passing" }], "cost": "$1.20" }],
  "chats": [{ "id": "c-…", "featureId": "f-…", "title": "Conductor", "agent": "claude",
              "running": false, "waiting": true, "lastAt": "2026-12-21T09:00:00.000Z" }],
  "tree": { "folders": [], "children": { "root": ["f-…"] }, "collapsed": [] },
  "wishesTab": true, "wishes": [/* wishes waiting for you */], "halls": [{ "id": "home", "name": "Home" }], "hall": "home"
}
```

A chat with no `repo` is the feature's **central chat** (the conductor); one with a `repo` is that repo's chat.
`running`: it is working now. `waiting`: it waits for you (a question, a permission, or its turn ended).

### `GET /api/state[?hall=<id>]`

One hall whole, for the phone layout, which follows a hall of its own (unknown or none: the one the desktop shows). For a
script, `/api/overview` is smaller and steadier: `state` is the app's own state and changes with it.

```jsonc
{
  "label": "Superconductor on studio", "host": "studio", "device": "My phone",
  "hall": "default", "halls": [{ "id": "default", "name": "Home hall" }],
  "state": { "features": [ … ], "chats": [ … ], "sidebar": { … }, "wishRuns": [ … ], … },
  // the chats that work or wait; waiting: the open questions' and permissions' ids
  "activity": [{ "chatId": "c-…", "running": true, "waiting": [] }]
}
```

### `POST /api/invoke`

Runs one of the window's own channels, as the desktop layout does: `{"channel": "<name>", "args": [ … ]}` answers
`{"value": <what the channel returned>}`. Only the channels on the allow-list run (see
[Channels](#channels-for-apiinvoke)), with their arguments checked against their schema first. Many channels return
a `Result`, so `value` is `{"ok": true, "value": …}` or `{"ok": false, "error": "…"}`. Check `ok` as well as the HTTP status.
Bytes (attachments) travel as `{"$bytes": "<base64>"}`.

```sh
curl -s -X POST "$SC_URL/api/invoke" -H "authorization: Bearer $SC_TOKEN" -H 'x-superconductor: 1' \
  -H 'content-type: application/json' -d '{"channel":"chat:events","args":["c-1234"]}'
```

### `GET /api/events?since=<seq>`

The window's events (state changes, chat events, update log) as a long poll: `{"seq": N, "events": [ … ]}`, or
`{"seq": N, "events": [], "reset": true}` when `since` is too old (reload what you show, then go on from `seq`).
Start with `since=-1` (it answers at once, with `reset` and the current `seq`), then pass the `seq` you got each
time. When nothing is new it waits up to 15 s before it answers.

### `GET /api/stream`

Server-sent events: one `data: {"chatId": "…"}` (or `{}`: the state; `{"auditions": true}`; `{"look": …}`) each time
something changes, so you know what to fetch again. A `: ping` comment every 25 s keeps it open.

### Chats

| Route | Body | Answer |
| --- | --- | --- |
| `GET /api/chats/<chatId>[?notes=0&thinking=0&tools=0]` | | The chat's view (its items, queued messages, open permission or question). |
| `POST /api/chats/<chatId>/send` | `{"text": "…"}` | `{"ok": true}`, or 400 with the reason |
| `POST /api/chats/<chatId>/stop` | | `{"ok": true}` |
| `POST /api/chats/<chatId>/permission` | `{"id": "…", "answer": "allow" \| "always" \| "deny"}` | `{"ok": true}` |
| `POST /api/chats/<chatId>/question` | `{"id": "…", "answers": {"<question>": "<answer>"}}` | `{"ok": true}` |
| `POST /api/chats/new` | `{"hall"?: "…"}` | `{"chatId": "…"}`: a standalone chat |

### Features

| Route | Body | Answer |
| --- | --- | --- |
| `GET /api/features/repos` | | `{"repos": [{"name", "label"?, "line"?}]}`: the repos a feature can start with |
| `POST /api/features/new` | `{"repos": ["…"], "text"?: "…", "size"?: "sketch" \| "piece" \| "symphony", "hall"?: "…"}` | `{"featureId": "…"}` |
| `GET /api/features/<id>` | | Its PRs and which header actions it offers now |
| `POST /api/features/<id>/<action>` | `autopilot {on}`, `prs {draft}`, `merge`, `bless {url, hash, decision}`, `retire {mode}`, `fight`, `copilot {repo}`, `fix-check {repo, name}`, `fix-thread {repo, url}` | `{"ok": true, "message"?}`, or 409 |
| `GET /api/features/<id>/retire` | | What archiving it would close and lose |

`feature:create` over `/api/invoke` does the same as `/api/features/new` and takes more (a title, the agent). The CLI uses it.

### Wishes

| Route | Body | Answer |
| --- | --- | --- |
| `GET /api/wishes/repos` | | `{"repos": ["…"]}`: the repos a wish can be added to |
| `GET /api/wishes/agents` | | `{"agents": [{"value", "label", "models": […]}]}` |
| `GET /api/wishes/me` | | This instance as other instances see it (name, tags), and the tags each repo's wishes need |
| `GET /api/wishes/list` | | `{"wishes": […], "errors": […], "me": {…}}`: the open wishes and who holds each |
| `POST /api/wishes` | `{"repo", "title", "body"?, "agents"?: {"triage"?, "verify"?, …}, "needs"?: ["tag"]}` | `{"number": 42, "url": "https://github.com/…/issues/42"}`. 400: no title, title over 256 or body over 20 000 characters, or a repo not in `/api/wishes/repos`. 502: GitHub failed. |
| `POST /api/wishes/take` | `{"repo", "number", "carrier"?: "slack"}` | `{"ok": true, "message"?}`, or 409 |
| `POST /api/wishes/release` | `{"key": "<repo>#<n>"}` | `{"ok": true}`, or 409 |
| `GET /api/wish?key=<repo>#<n>` | | A wish waiting for you, with the answers given on its issue since it asked; 404 if it does not wait |
| `POST /api/wish/answer` | `{"key", "answers": ["…"], "fullyAnswered"?: true}` | `{"ok": true, "message"}`. `fullyAnswered` removes `sc:needs-human`, so it carries on. |
| `POST /api/wish/accept-risk` | `{"key"}` | `{"ok": true, "message"}`: a wish held for 🟠 Medium merge risk is marked OK |

### `GET|POST /api/todos`

The personal Todo list. `GET` returns `{"nodes": [ … ], "today": "2026-12-21"}`. `POST` takes one change and returns the
list as it is afterwards: `{"op": "add", "title", "parentId"?}`, `{"op": "edit", "id", "title"}`,
`{"op": "done", "id", "done": true}`, `{"op": "delete", "id"}`.

### Also served

`GET /api/auditions` and `POST /api/auditions/…` (the Auditions view), `GET|POST /api/update` (the app's own update),
`POST /api/look` (colour scheme and theme), `GET /api/peers` and `/peer/<slug>/…` (other instances on the radio),
`/notes/` (the liner notes), and `/phone/` and `/desk/` (Offstage's phone and desktop layouts: the window's built UI). `/`
sends a paired device to `phone/` and gives any other the pairing page. These are for Offstage's own pages. See `remote.ts`.

## Channels for `/api/invoke`

The allow-list is the API. [`REMOTE_ALLOWED`](../src/shared/remote-api.ts) is the source of truth for which channels
a remote caller may run, and [`REMOTE_SCHEMAS`](../src/shared/remote-schemas.ts) for their arguments (zod tuples).
Every other channel is refused with 403, and a channel added to the window later stays local until it is listed there.
The lists below are taken from those files. `test/sc-cli.test.ts` checks that every channel named here is on the list.

Argument types: `object` is checked for its type only (the handler normalises the rest); `x?` may be left out or
`null`; `agent` is `"claude"`, `"copilot"` or `"local:<name>"`.

### The common ones

**Create a feature**: `feature:create` `[input]`. `input` is a `NewFeature` (`src/shared/types.ts`):
`{title?, repos?: string[], text?, size?: "sketch"|"piece"|"symphony", agent?: "claude"|"copilot", line?, profile?,
jira?: {key} | {create}}`. With `text` the feature's central chat starts on it at once. The value is
`{"ok": true, "value": <Feature>}` (its `id`, `name`, `folder`, `repos`, …).

```sh
curl -s -X POST "$SC_URL/api/invoke" -H "authorization: Bearer $SC_TOKEN" -H 'x-superconductor: 1' \
  -H 'content-type: application/json' \
  -d '{"channel":"feature:create","args":[{"title":"Dark mode","repos":["app"],"text":"Add a dark theme","size":"sketch"}]}'
```

**Open a chat**: `chat:create` `[featureId, agent?, repo?]`. With no `repo` it is a central chat in the feature folder,
and with one it is that repo's chat. The value is `{"ok": true, "value": <Chat>}`.

**Send to a chat**: `chat:send` `[chatId, text]`. This queues the message if the chat is working, and starts a turn if it is not.
`{"ok": true}`, or `{"ok": false, "error": "Unknown chat."}`. (`POST /api/chats/<id>/send` does the same.)

**Read a chat**: `chat:events` `[chatId]`. The transcript's events (`src/shared/chat.ts` `ChatEvent`), oldest
first. `GET /api/chats/<id>` gives the folded view the phone shows instead.

**Add a wish**: `wishes:create` `[repo, title, body, agents?, needs?]`. This is the same as `POST /api/wishes` without that
route's length checks. The value is `{"ok": true, "value": {"number", "url"}}`.

**A feature's files**: `docs:get` `[featureId]` reads `brief.md`, `plan.md`, `briefs/`, `log.md` and the to-dos;
`docs:write` `[featureId, "brief"|"plan", text]`, `docs:tick` `[featureId, line, done]`,
`docs:addTodo` `[featureId, {title, details?, repo?}]`, `docs:status` `[featureId]`.
`docs:note` `[featureId, to?, text]` delivers a note to the feature's agents, so it **starts a real agent turn**.

**The whole state**: `state:get` `[]`. Every feature (all halls), as the window has it.

### Local only

Deliberately not on the list, so `/api/invoke` refuses them:

<!-- local-only -->
- Terminals (`term:*`, e.g. `term:create`) and anything that opens something on the machine: `shell:*`, `apps:*`,
  `artifacts:open`, file pickers, `linernotes:openFolder`.
- The instance's own switches: `radio:*`, `remote:*` (pairing itself), `spotify:*`, `halls:*`, `app:update`,
  `app:updateWhenIdle`, `azure:login`. So is its Stream Deck: `deck:status`, `deck:set`, `deck:orchestra`, `deck:show`, `deck:deal`, `deck:setups`,
  `deck:saveSetups`, `deck:page`, and its info scripts: `deck:info`, `deck:infoRun`, `deck:infoOpen`.
- Reading or probing the machine's disk: `config:checkRepo`, `config:scanRepos`, `config:previewLocalFiles`,
  `config:repoRules`, `conductor:import`.
- Settings: `config:save` (it sets the bash path and repo scripts, so a caller could run code), `config:setJiraToken`,
  `localLlm:test` (it sends a key to any URL) and `acp:test` (it starts the program it is given).
<!-- /local-only -->

### Every allowed channel, by area

#### state

| Channel | Arguments |
| --- | --- |
| `state:get` | none |
| `state:archivedVisits` | none |

#### sidebar

| Channel | Arguments |
| --- | --- |
| `sidebar:save` | `sidebar: object` |

#### todolist

| Channel | Arguments |
| --- | --- |
| `todolist:get` | none |
| `todolist:save` | `list: {items?: object[]}` |
| `todolist:toChat` | `text: string` |

#### worklog

| Channel | Arguments |
| --- | --- |
| `worklog:get` | `from: string, to: string` |

#### config

| Channel | Arguments |
| --- | --- |
| `config:get` | none |
| `config:setFavouriteYear` | `year: number\|null` |

#### song

| Channel | Arguments |
| --- | --- |
| `song:trivia` | `name: string` |
| `song:extract` | `name: string` |
| `song:preview` | `name: string` |
| `song:spotify` | `name: string` |

#### jira

| Channel | Arguments |
| --- | --- |
| `jira:test` | `line?: string` |
| `jira:issue` | `key: string, line?: string` |
| `jira:mine` | `line?: string` |
| `jira:feature` | `featureId: string` |
| `jira:transitions` | `featureId: string, key: string` |
| `jira:setStatus` | `featureId: string, key: string, moveId: string` |
| `jira:giveBack` | `featureId: string, key: string` |
| `jira:setTask` | `featureId: string, key: string\|null, opts?: object` |
| `jira:planTaskChange` | `featureId: string, key: string` |
| `jira:applyTaskChange` | `featureId: string, key: string, choices: {[k]: string}, opts?: object` |
| `jira:previewRekey` | `featureId: string, repo: string, key: string\|null` |
| `jira:planning` | none |
| `jira:planningCurrent` | `url: string, on: boolean` |
| `jira:setSubtask` | `featureId: string, repo: string, key: string\|null, opts?: object` |
| `jira:createStory` | `epic: string, summary: string, line?: string, concert?: string` |
| `jira:createTask` | `featureId: string, summary: string, link?: boolean` |
| `jira:setConcert` | `featureId: string, name: string\|null` |
| `jira:align` | `featureId: string` |
| `jira:subtasksForPrs` | `featureId: string, repos: string[]` |
| `jira:createSubtask` | `featureId: string, repo: string, opts?: object` |

#### feature

| Channel | Arguments |
| --- | --- |
| `feature:details` | `featureId: string, details: object` |
| `feature:updateBlurb` | `featureId: string` |
| `feature:components` | `featureId: string, repo: string, components: string[]\|null\|"suggest"` |
| `feature:addable` | `featureId: string` |
| `feature:scripts` | `featureId: string, repo: string` |
| `feature:create` | `input: object` |
| `feature:link` | `featureId: string, other: object` |
| `feature:unlink` | `featureId: string, otherId: string` |
| `feature:setRepoModel` | `featureId: string, repo: string, choice: {agent}\|null` |
| `feature:addRepo` | `featureId: string, repo: string, from?: object` |
| `feature:dropRepo` | `featureId: string, repo: string, mode: archive\|delete` |
| `feature:setRevisions` | `featureId: string, n: number\|null` |
| `feature:setQuotaResumes` | `featureId: string, n: number` |
| `feature:resumeQuotaNow` | `featureId: string` |
| `feature:startAutopilot` | `featureId: string, message?: string, opts?: object` |
| `feature:bless` | `featureId: string, url: string, hash: string, decision: bless\|dismiss` |
| `feature:stopAutopilot` | `featureId: string` |
| `feature:greenlightAutopilot` | `featureId: string, repo: string` |
| `feature:setAutoSteps` | `featureId: string, steps: object` |
| `feature:archive` | `id: string` |
| `feature:retirePlan` | `id: string` |
| `feature:retire` | `id: string, mode: archive\|delete` |
| `feature:restore` | `id: string` |
| `feature:fork` | `featureId: string, chatId: string, n: number, opts: {repos: string[], title?: string}` |
| `feature:setupLog` | `id: string, repo: string` |
| `feature:overview` | `featureId: string, fresh?: boolean` |
| `feature:copyLocalFiles` | `featureId: string, repo: string` |
| `feature:syncLocalFiles` | `featureId: string, repo: string, paths: string[], how: take\|send\|keep` |
| `feature:localFilePair` | `featureId: string, repo: string, path: string` |

#### standalone

| Channel | Arguments |
| --- | --- |
| `standalone:create` | `agent?: agent` |
| `standalone:promote` | `id: string, opts: object` |

#### overlaps

| Channel | Arguments |
| --- | --- |
| `overlaps:get` | none |

#### release

| Channel | Arguments |
| --- | --- |
| `release:plan` | `featureId: string, repo: string` |
| `release:tag` | `featureId: string, repo: string, prefix: string` |

#### github

| Channel | Arguments |
| --- | --- |
| `github:approval` | `featureId: string, repo: string, tags: string[]` |
| `github:copilotReview` | `featureId: string, repo?: string` |
| `github:reviewerSuggestions` | `featureId: string, repo: string, pr: number` |
| `github:searchReviewers` | `featureId: string, repo: string, text: string` |
| `github:requestReviewers` | `featureId: string, repo: string, pr: number, who: object[]` |
| `github:status` | `featureId: string, repo: string` |
| `github:push` | `featureId: string, repo: string` |
| `github:pull` | `featureId: string, repo: string` |
| `github:syncBase` | `featureId: string, repo: string, how: ff\|rebase\|merge, forcePush?: boolean` |
| `github:merge` | `featureId: string, repo: string, method: squash\|merge\|rebase` |
| `github:rename` | `featureId: string, repo: string, name: string` |

#### slack

| Channel | Arguments |
| --- | --- |
| `slack:reviewInfo` | `featureId: string, prUrl?: string` |
| `slack:searchPeople` | `featureId: string, text: string` |
| `slack:linkPerson` | `featureId: string, login: string, person: object\|null` |
| `slack:send` | `featureId: string, sends: object[]` |
| `slack:nudge` | `featureId: string, prUrl: string, login: string, text: string` |

#### wishes

| Channel | Arguments |
| --- | --- |
| `wishes:list` | `line?: string` |
| `wishes:me` | none |
| `wishes:repos` | none |
| `wishes:create` | `repo: string, title: string, body: string, agents?: object, needs?: string[], by?: unknown` |

#### tuning

| Channel | Arguments |
| --- | --- |
| `tuning:overview` | `line?: string, force?: boolean` |
| `tuning:tuneUp` | `repo: string, packages?: string[]` |
| `tuning:mute` | `repo: string, days: number\|null\|"off"` |

#### auditions

| Channel | Arguments |
| --- | --- |
| `auditions:overview` | `force?: boolean` |
| `auditions:autopilot` | `slug: string, number: number` |
| `auditions:postpone` | `slug: string, number: number, days: number\|null\|"off"` |
| `auditions:start` | `repo: string, number: number` |
| `auditions:edit` | `id: string, patch: {verdict?: approve\|comment, body?, drop?: string[]}` |
| `auditions:post` | `id: string` |
| `auditions:discard` | `id: string` |

#### automations

`featureId` is a run's feature. A schedule is `{every: "hour", minute}`, `{every: "day", at: "HH:MM"}` or `{every: "week", day: 0–6 (0 is Sunday), at: "HH:MM"}`, in the machine's local time.

| Channel | Arguments |
| --- | --- |
| `automations:overview` | none |
| `automations:save` | `input: {id?, name, prompt, repo, schedule, profile?, maxUsd?, enabled}` |
| `automations:remove` | `id: string` |
| `automations:run` | `id: string` |
| `automations:dismissError` | `id: string` |
| `automations:approve` | `featureId: string` |
| `automations:revise` | `featureId: string, text: string` |
| `automations:discard` | `featureId: string` |
| `automations:archive` | `featureId: string` |

#### commissions

| Channel | Arguments |
| --- | --- |
| `commissions:status` | none |

#### supervisor

| Channel | Arguments |
| --- | --- |
| `supervisor:runs` | none |
| `supervisor:takeOver` | `repo: string, number: number, carrier?: github\|slack` |
| `supervisor:release` | `key: string` |
| `supervisor:answer` | `key: string, answers: string[], fullyAnswered: boolean` |
| `supervisor:answerFromChat` | `key: string, text: string` |
| `supervisor:acceptRisk` | `key: string` |
| `supervisor:rejectShadow` | `key: string` |
| `supervisor:verdictStats` | `line: string` |
| `supervisor:pauseAll` | none |
| `supervisor:setEnabled` | `line: string, enabled: boolean` |

#### features

| Channel | Arguments |
| --- | --- |
| `features:usage` | `featureId: string` |

#### usage

| Channel | Arguments |
| --- | --- |
| `usage:summary` | none |

#### repo

| Channel | Arguments |
| --- | --- |
| `repo:starts` | `repoName: string, query: string` |

#### linernotes

| Channel | Arguments |
| --- | --- |
| `linernotes:rebuild` | none |
| `linernotes:info` | none |
| `linernotes:ofArchived` | `folders: string[]` |

#### archived

| Channel | Arguments |
| --- | --- |
| `archived:list` | none |
| `archived:chat` | `folder: string, chatId: string` |
| `archived:docs` | `folder: string` |
| `archived:continue` | `folder: string, opts: {repos: string[]}` |

#### platform

| Channel | Arguments |
| --- | --- |
| `platform:next` | `featureId: string, input: object` |
| `platform:supersede` | `featureId: string, n: number, superseded: boolean` |

#### app

| Channel | Arguments |
| --- | --- |
| `app:logPath` | none |
| `app:doctor` | none |
| `app:checkForUpdate` | `fetch?: boolean` |
| `app:updateStart` | none |
| `app:updateStatus` | none |
| `app:agentsWorking` | none |
| `app:agentsWorkingList` | none |
| `app:agentsOverview` | none |
| `app:stopSubagent` | `chatId: string, id: string` |

#### chat

| Channel | Arguments |
| --- | --- |
| `chat:create` | `featureId: string, agent?: agent, repo?: string` |
| `chat:startRepo` | `featureId: string, repo: string, message: string, agent?: agent` |
| `chat:answerProposal` | `featureId: string, chatId: string, id: string, repos: string[]` |
| `chat:models` | `agent: agent` |
| `chat:commands` | `chatId: string` |
| `chat:remove` | `chatId: string` |
| `chat:events` | `chatId: string` |
| `chat:turns` | `chatId: string` |
| `chat:rewind` | `chatId: string, n: number` |
| `chat:undoRewind` | `chatId: string` |
| `chat:continueWith` | `chatId: string, agent: Agent` |
| `chat:usage` | `chatId: string` |
| `chat:activity` | none |
| `chat:send` | `chatId: string, text: string` |
| `chat:sendUser` | `chatId: string, m: object` |
| `chat:attach` | `chatId: string, files: object[]` |
| `chat:interrupt` | `chatId: string` |
| `chat:cancelQueued` | `chatId: string, index: number, text: string` |
| `chat:steerQueued` | `chatId: string, index: number, text: string` |
| `chat:answerPermission` | `chatId: string, id: string, answer: allow\|always\|deny` |
| `chat:answerQuestion` | `chatId: string, id: string, answers: {[k]: string}\|null` |
| `chat:mcpSignIn` | `chatId: string, server: string` |
| `chat:configure` | `chatId: string, patch: {model?, effort?, mode?}` |

#### docs

| Channel | Arguments |
| --- | --- |
| `docs:get` | `featureId: string` |
| `docs:write` | `featureId: string, doc: brief\|plan, text: string` |
| `docs:writeRepoBrief` | `featureId: string, repo: string, text: string` |
| `docs:tick` | `featureId: string, line: number, done: boolean` |
| `docs:todo` | `featureId: string, line: number, done: boolean` |
| `docs:addTodo` | `featureId: string, t: {title, details?, repo?}` |
| `docs:note` | `featureId: string, to?: string, text: string` |
| `docs:status` | `featureId: string` |

#### scratch

| Channel | Arguments |
| --- | --- |
| `scratch:list` | `featureId: string` |
| `scratch:read` | `featureId: string, id: string` |
| `scratch:write` | `featureId: string, id: string, text: string` |
| `scratch:create` | `featureId: string, repo?: string` |
| `scratch:delete` | `featureId: string, id: string` |
| `scratch:noteToSelf` | `featureId: string, scope: hall\|feature\|repo, text: string, repo?: string` |

#### attachments

| Channel | Arguments |
| --- | --- |
| `attachments:list` | `featureId: string` |

#### artifacts

| Channel | Arguments |
| --- | --- |
| `artifacts:list` | `featureId: string` |
| `artifacts:read` | `featureId: string, rel: string` |

#### lessons

| Channel | Arguments |
| --- | --- |
| `lessons:list` | `repo: string` |
| `lessons:chat` | `featureId: string, repo: string` |
| `lessons:retire` | `repo: string, id: string, retire: boolean` |
| `lessons:laws` | none |
| `lessons:makeLaw` | `repo: string, id: string` |
| `lessons:unmakeLaw` | `id: string` |

#### coda

| Channel | Arguments |
| --- | --- |
| `coda:run` | `featureId: string` |
| `coda:runArchived` | `folder: string` |
| `coda:overview` | none |
| `coda:learn` | `repo: string, id: string` |
| `coda:forget` | `repo: string, id: string` |
| `coda:dismissRun` | `id: string` |

#### playbill

| Channel | Arguments |
| --- | --- |
| `playbill:repo` | `repo: string, fresh?: boolean` |
| `playbill:releasePlan` | `repo: string` |
| `playbill:tagRelease` | `repo: string, prefix: string` |

#### files

| Channel | Arguments |
| --- | --- |
| `files:list` | `featureId: string, repo: string` |
| `files:dir` | `featureId: string, repo: string, dir: string` |
| `files:read` | `featureId: string, repo: string, path: string` |
| `files:readBase` | `featureId: string, repo: string, path: string` |
| `files:write` | `featureId: string, repo: string, path: string, text: string, expected: string` |

#### diff

| Channel | Arguments |
| --- | --- |
| `diff:changes` | `featureId: string, repo: string` |
| `diff:patch` | `featureId: string, repo: string, path: string` |
| `diff:discardHunk` | `featureId: string, repo: string, path: string, hunkIndex: integer, header: string` |

#### commits

| Channel | Arguments |
| --- | --- |
| `commits:list` | `featureId: string, repo: string` |
| `commits:files` | `featureId: string, repo: string, sha: string` |
| `commits:patch` | `featureId: string, repo: string, sha: string, path: string` |

#### comments

| Channel | Arguments |
| --- | --- |
| `comments:add` | `c: {featureId, repo, file, line, side, lineText, body}` |
| `comments:remove` | `id: string` |
| `comments:resolve` | `id: string, resolved: boolean` |
| `comments:send` | `featureId: string, chatId: string` |

#### prthreads

| Channel | Arguments |
| --- | --- |
| `prthreads:send` | `featureId: string, repo: string, chatId: string, urls?: string[]` |

#### checks

| Channel | Arguments |
| --- | --- |
| `checks:fix` | `featureId: string, repo: string, chatId: string, checkName: string` |

#### run

| Channel | Arguments |
| --- | --- |
| `run:overview` | `featureId: string` |
| `run:summary` | none |
| `run:start` | `featureId: string, repo: string, script?: string` |
| `run:startAll` | `featureId: string, repo?: string` |
| `run:stop` | `terminalId: string` |
| `run:stopAll` | `featureId: string` |
| `run:stopHolder` | `featureId: string, pid: number` |

#### azure

| Channel | Arguments |
| --- | --- |
| `azure:status` | `featureId: string, fresh?: boolean` |
| `azure:subscribe` | `featureId: string, repo: string, script: string, tenant: string\|null` |

## The CLI: `scripts/sc.mjs`

A small client for this API: plain Node (18 or later, for `fetch`), no dependencies, the same on macOS, Windows and
Linux. Run it from a clone as `node scripts/sc.mjs …` or `npm run sc -- …`, or copy the one file anywhere.

| Command | What it does |
| --- | --- |
| `sc pair <url> <code> [--name <device>]` | `POST /api/pair`, then keeps `{url, token}` in `~/.config/superconductor/sc.json` (mode 0600 where the OS has modes). |
| `sc status [--json] [--hall <id>]` | `GET /api/overview`: features (name, title, status, PRs, id) and chats (id, running / waiting / idle, feature, title). `--json` prints it raw. |
| `sc feature new <title> [--repo <r>]... [--text "…"] [--size sketch\|piece\|symphony] [--agent claude\|copilot]` | Invokes `feature:create` and prints the new feature's name and id. |
| `sc wish add <repo> <title> [--body "…" \| --body-file <file>]` | `POST /api/wishes` and prints the issue's number and URL (`--body-file -` reads stdin). |
| `sc chat send <chatId\|feature> <text…>` | Invokes `chat:send`. A feature's name or id means its central chat. `-` as the text reads stdin. |
| `sc invoke <channel> [jsonArgs]` | Any allowed channel, with a JSON array of its arguments, and prints the value. |
| `sc help` | Usage. |

`SC_URL` and `SC_TOKEN` override the file (each on its own), and `SC_CONFIG` names another file. Errors print the
server's `error` and exit 1. Usage errors exit 2.

### The four verbs as curl

```sh
# status
curl -s "$SC_URL/api/overview" -H "authorization: Bearer $SC_TOKEN"
# feature new
curl -s -X POST "$SC_URL/api/invoke" -H "authorization: Bearer $SC_TOKEN" -H 'x-superconductor: 1' \
  -H 'content-type: application/json' -d '{"channel":"feature:create","args":[{"title":"Dark mode","repos":["app"],"size":"sketch"}]}'
# wish add
curl -s -X POST "$SC_URL/api/wishes" -H "authorization: Bearer $SC_TOKEN" -H 'x-superconductor: 1' \
  -H 'content-type: application/json' -d '{"repo":"app","title":"Faster builds","body":"CI takes 20 minutes."}'
# chat send
curl -s -X POST "$SC_URL/api/invoke" -H "authorization: Bearer $SC_TOKEN" -H 'x-superconductor: 1' \
  -H 'content-type: application/json' -d '{"channel":"chat:send","args":["c-1234","Run the tests again"]}'
```

(`$SC_URL` without its trailing slash here. Pairing with curl is under [Turning it on and pairing](#turning-it-on-and-pairing).)

## Driving Superconductor from your own Claude Code session

An agent outside the app (your own Claude Code or Copilot session, a CI job, another machine) needs only the CLI and
one pairing code:

```sh
# once: Configure → System → Remote access → Pair a device, then
node scripts/sc.mjs pair http://100.64.0.1:7744/ 123456 --name "claude on laptop"

node scripts/sc.mjs status                                   # what runs, what waits for you
node scripts/sc.mjs feature new "Dark mode" --repo app --size sketch --text "Add a dark theme to the settings page"
node scripts/sc.mjs wish add app "Faster builds" --body-file notes.md
node scripts/sc.mjs chat send rap-god "Rebase on main and run the tests"   # the feature's central chat
node scripts/sc.mjs invoke chat:events '["c-1234"]'          # read a chat's transcript
```

In a sandbox or CI, where nothing should be written to the home folder, set `SC_URL` and `SC_TOKEN` instead of
pairing there. The token is a device's password: keep it in a secret store, and revoke the device when you are done.
