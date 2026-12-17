# Code review workflow

`assisted-delivery-code-review` gives ServiceNow code a fresh, read-only
review against ServiceNow's published practices. It never changes code; a
human decides what gets fixed.

## 1. Review

Point the agent (directly, or through `assisted-delivery-supervisor`) at a
folder or files: scripts, an update-set / application XML export, or a
Fluent project. Optionally name the application, instance alias, and focus
areas.

It produces `code-review-<work label>-vNNN.html` and `.json` in the
application's `reviews\` folder (see [document-layout.md](document-layout.md)). Each finding
has an ID (`F-001`…), severity, category, confidence, exact file and lines,
the current code, a suggested replacement, the reason, the ServiceNow
practice involved, and any read-only instance check. Every decision starts
as `pending`.

## 2. Walk-through and decisions

Decisions are recorded in the main Claude session, never by the agent
(agents run in the background and cannot hold a conversation). Ask Claude to
walk through the report; it explains each finding and records your call:

```
npm run code-review:decide -- "<code-review-vNNN.json>" --finding F-003,F-004 --decision approved --note "..."
npm run code-review:decide -- "<code-review-vNNN.json>" --summary
```

Decisions are `approved`, `rejected`, `deferred`, or `pending` (to undo).
Only the `decision` field changes; an unknown ID or invalid decision records
nothing.

## 3. Fix

Ask for the approved findings to be applied by `assisted-delivery-code-writer`
in **fix mode** (see `code-writer-workflow.md`). Intake first confirms how the
fixes should reach the instance: Fluent project edits, copy/paste
instructions, background scripts, or fix scripts. The writer checks drift and
writes only approved, unchanged findings. For Fluent edits it applies them
with the toolkit and builds the project; for the other forms you apply what
it writes yourself. You can also check drift yourself first:

```
npm run code-review:drift -- "<code-review-vNNN.json>" --approved-only
```

| Result | Meaning | Apply? |
|---|---|---|
| unchanged | file identical to the reviewed version | yes |
| intact | file changed elsewhere; reviewed lines still in place | yes |
| moved | code still present at different lines | re-confirm first |
| changed | reviewed code is gone or different | no — re-review |
| missing | file no longer exists | no |

The command exits with code 2 when anything is not safe to apply. Each
approved finding's `suggestedCode` replaces exactly its `currentCode` lines.

## 4. Re-review

Run the agent again on the same code with the same review name and the
prior JSON. The new version records each earlier finding as `resolved`,
`unresolved`, `regressed`, or `not_applicable`, and reports anything new.

All commands run from `${CLAUDE_PLUGIN_DATA}/toolkit`. The validator
(`npm run validate:assisted-code-review -- <json> [--fresh]`) is run by the
agent itself; `--fresh` also proves no reviewed file changed during the
review.
