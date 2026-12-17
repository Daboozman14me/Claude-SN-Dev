# ServiceNow Assisted Delivery (1.0.0)

> The full guide, covering what the agents are for, each agent, installation, permissions, customizing and
> troubleshooting, is the separate file `servicenow-assisted-delivery-1.0.0-guide.html` sent with this package.

A supervisor and eleven specialist agents for Claude Code that take a ServiceNow application from
source documents to a delivered, documented and tracked capability, with a person approving every step:
requirements extraction, current-state research, solution advice, technical design, epics and stories,
test design, code review, code writing, Agile backlog load/sync, project setup, and user guides.

## Before you start

You need, already working:

- **Claude Code**, signed in.
- **The ServiceNow SDK plugin** (`servicenow-sdk@claude-plugins-official`) and a `now-sdk` credential
  alias for each instance you will work with.
- **The `now-sdk` command installed**, once: `npm install -g @servicenow/sdk`, then check that
  `now-sdk --version` works in a new terminal. The agents run this installed command rather than
  `npx`, because organisation policy may ask before every `npx` command.
- **Node.js and npm** on your PATH, with access to the npm registry. The first session after installing
  downloads the toolkit's dependencies.

## Install

**From GitHub** (if you have access to the repo):

```
/plugin marketplace add <owner>/<repo>
/plugin install servicenow-assisted-delivery@assisted-delivery
```

**From the zip:**

1. Unzip `servicenow-assisted-delivery-1.0.0.zip` somewhere permanent, for example `C:\Tools\servicenow-assisted-delivery-1.0.0`. Claude Code reads the
   marketplace from that folder, so don't delete it.
2. In Claude Code:
   ```
   /plugin marketplace add C:\Tools\servicenow-assisted-delivery-1.0.0
   /plugin install servicenow-assisted-delivery@assisted-delivery
   ```

Then **restart Claude Code**. On the first start it prints "Assisted Delivery toolkit installed" once
its dependencies are in place (this can take a minute or two).

## Use

Start delivery work with the supervisor in charge, from the folder your projects live in
(by default `%USERPROFILE%\ServiceNow-Assisted`):

```
claude --agent assisted-delivery-supervisor
```

Say "hi" to see your registered projects, "let's start a new project" to set one up, or
"let's pick up on <project>" to see where one stands and what's next. The supervisor hands each step to
the right specialist; you approve every document and every change.

The specialists also appear in `/agents` as `servicenow-assisted-delivery:<name>` if you want to call
one directly.

## What the agents may and may not do

A guard hook runs before every shell command an agent issues. Agents may **read** a ServiceNow instance
with `now-sdk query` (never credential tables or secret fields). They may **not** write to an instance,
deploy, install, commit, push, or call out to the network: those stay with you. The code writer writes
code only into the project folder for its run, or as scripts and copy/paste instructions for you to apply.

The same guard approves the agents' routine work so you aren't asked about every step: reading the
instance, running the toolkit's own scripts, building, read-only git, and reading and writing files
inside your project folders (`%USERPROFILE%\ServiceNow-Assisted` and any program folder registered during
project setup). You will still be asked before anything unusual or hard to undo: deleting files,
installing packages, cloning a repo, creating a project from the instance, PowerShell or other shell
wrappers, and any write outside your project folders or into `.claude` or `.git` folders. Your own
commands in a normal session are never approved on your behalf.

## Updating

- **GitHub:** `/plugin marketplace update assisted-delivery`, then `/plugin update servicenow-assisted-delivery@assisted-delivery`.
- **Zip:** unzip the new version over the old folder (or into a new one and re-add it), then run the
  same two update commands.

Restart Claude Code after updating. Your projects, documents and project registry
(`%USERPROFILE%\.claude\assisted-delivery-programs.json`) are not touched by installs or updates.

## Documentation

The `docs/` folder inside the plugin explains each workflow: document layout, project setup interview,
lookups, code review, code writer, backlog, update-set deltas and user guides.
