# Claude-SN-Dev

This repo holds the **ServiceNow Assisted Delivery toolkit**: a set of Claude
Code custom subagents (ported from a GitHub Copilot multi-agent toolkit) plus
their supporting TypeScript library and skills. It is scoped to the toolkit
and its configuration only — it does **not** contain any ServiceNow client
project artifacts (those live separately, outside this repo).

## Getting started

After installing (see `docs/settings-permissions.md`), create the desktop icon
once:

```
cd assisted-delivery
npm run setup:shortcut
npm run setup:hooks
```

`setup:hooks` makes every `git push` run the behaviour evals for the agents it changes (see
`docs/evals.md`).

**Assisted Delivery** on the desktop opens Windows Terminal (PowerShell) in
`%USERPROFILE%\ServiceNow-Assisted` with the supervisor in charge
(`claude --agent assisted-delivery-supervisor`). Start delivery work there;
plain `claude` stays a normal session. Only the session you start can launch
and resume specialists, so the supervisor routes reliably only when it *is*
the session. Say "hi" to see your registered projects, "let's pick up on
<project>" for where one stands and the next step, or "let's start a new
project" to set one up. Documents land at each project's registered
location — see `docs/document-layout.md`.

## What's in here

- `agents/` — the subagent definitions: `assisted-delivery-supervisor` (the
  orchestration hub) plus eleven active specialists (`requirements-extractor`,
  `research`, `solution-advisor`, `technical-design`, `story-drafter`,
  `test-design`, `scaffolding`, `code-review`, `code-writer`, `backlog`, `user-guide`), and one disabled
  work-in-progress agent (`assisted-delivery-level-of-effort.md.disabled` —
  still undersizes on a second clean engagement; do not re-enable until
  refined). Only `research`, `code-review`, `code-writer`, `backlog`, `scaffolding` (setup checks), and `user-guide` (label checks) may query a
  ServiceNow instance, and all six are read-only. `backlog` changes Agile
  records only through an XML file the owner imports. `code-writer` is the only
  specialist that writes code, and only in the output form the human chose
  (Fluent project edits inside the folder named for the run, copy/paste
  instructions, or background/fix scripts in its report folder); humans apply
  every change, and no agent commits, pushes, or deploys.
- `assisted-delivery/` — the TypeScript toolkit the agents call into
  (`src/`, `tests/`, `package.json`). Run `npm install` then `npm test` here
  after cloning; `node_modules/` and the runtime `cache/` folder are
  gitignored, not tracked.
- `skills/` — the two skills `assisted-delivery-research` depends on
  (`application-audit`, `architecture-report`).
- `docs/octane-integration-design.md` — design notes from an ongoing
  discussion on using these agents as building blocks for a persisted,
  governed context-file model (inspired by the "Octane" methodology).
- `docs/settings-permissions.md` — the Claude Code permission entries this
  toolkit needs, for setting it up on another machine.
- `docs/document-layout.md` — where every agent's documents live (the
  application's registered location, one folder per document type, work
  labels in file names) and how to move documents from the old layout.
- `docs/lookup-workflow.md` — how Solution Advisor and Technical Design pause
  for a few exact current-state facts, and how the supervisor runs a
  Research lookup and resumes them.
- `docs/code-review-workflow.md` — how a code review flows from report to
  human decisions to fixes to re-review.
- `docs/backlog-workflow.md` — loading approved stories into ServiceNow Agile,
  syncing delivered work after each deploy, the owner's XML import, and the
  read-only verification.
- `docs/evals.md` — behavioural evals (`npm run evals`): real agent runs against safety and
  soundness cases, isolated from any instance, scored and reported locally; how to add cases.
- `docs/update-set-delta-workflow.md` — packaging a reviewed Fluent change as a
  delta update set (only added/changed/deleted records) for teams that promote
  update sets instead of deploying from git, with the read-only mixed-mode
  precheck against the target instance.
- `docs/user-guide-workflow.md` — the end-user and admin guide written after a
  verified deploy, describing only delivered work, with every printed name
  checked on the instance.
- `docs/project-setup-interview.md` — the questions scaffolding asks at the
  start of a project (storage, instances, instance access, deploy, Agile,
  quality, decisions), why each exists, and how later agents read the
  recorded answers (`npm run setup:show`).
- `docs/code-writer-workflow.md` — intake, current-state research, and the
  four output forms (Fluent edits, copy/paste, background scripts, fix
  scripts) the code writer produces from stories, a request, or approved
  review fixes, and the automatic review that ends every run in a Completion
  Report; plus how a new Fluent app gets its own repo and is deployed by a
  manually started GitHub Actions workflow
  (`assisted-delivery/templates/github-actions/deploy-servicenow.yml`).

## How this repo is wired up on this machine

This repo does **not** hold its own copies of the agent/skill/toolkit files.
Each of `agents/`, `assisted-delivery/`, `skills/application-audit/`, and
`skills/architecture-report/` is a **Windows directory junction** pointing at
the live files Claude Code actually reads from `~/.claude/`. Editing an agent
file normally (through Claude Code, or any editor) *is* editing the
git-tracked file — there is no separate copy to keep in sync.

To set this up on a different machine:

1. Clone this repo.
2. Make sure the toolkit/agents/skills exist locally at the usual Claude Code
   paths (`~/.claude/agents/`, `~/.claude/assisted-delivery/`,
   `~/.claude/skills/application-audit/`, `~/.claude/skills/architecture-report/`).
3. Delete the plain `agents/`, `assisted-delivery/`, `skills/application-audit/`,
   `skills/architecture-report/` folders this clone creates, and replace them
   with junctions (from an elevated-not-required shell):
   ```
   mklink /J agents "<path to>\.claude\agents"
   mklink /J assisted-delivery "<path to>\.claude\assisted-delivery"
   mklink /J skills\application-audit "<path to>\.claude\skills\application-audit"
   mklink /J skills\architecture-report "<path to>\.claude\skills\architecture-report"
   ```
   (In Git Bash specifically, run `cmd /c mklink /J ...` with
   `MSYS_NO_PATHCONV=1` set, otherwise MSYS mangles the `/J` flag.)

## Reverting a bad agent change

Because the junction points at the real file, normal git history applies
directly to it: `git diff`, `git checkout -- <file>`, `git log`, and
`git revert` all work as usual. Commit before letting an agent edit itself so
there's always a clean checkpoint to fall back to. Note: Claude Code only
reads `~/.claude/agents/*.md` at session **startup**, so a revert won't be
picked up by an already-running session until it's restarted.

## Sharing the agents with others (plugin package)

Your own setup above stays as it is. To give the agents to someone else as an installable Claude Code
plugin, build the package from the live files:

```
node packaging/build-plugin.mjs
node --test packaging/
```

The build writes `dist/servicenow-assisted-delivery-<version>/` (a plugin marketplace folder) and the
same thing as a `.zip`, plus `.claude-plugin/marketplace.json` so this repo itself works as a GitHub
marketplace. It rewrites the toolkit paths to the plugin's data folder and prefixes the specialist names
the supervisor delegates to (`servicenow-assisted-delivery:<agent>`), and it fails rather than ship a
leftover `~/.claude/assisted-delivery` path, a path on this machine, or a bare specialist name. A
SessionStart hook installs the toolkit and its npm dependencies on the recipient's first start.
Recipients follow `packaging/README.md` (copied into the package). Never edit `dist/` by hand: change
the live files and rebuild. Bump `version` in `.claude-plugin/plugin.json` for each release so
`/plugin update` picks it up.
