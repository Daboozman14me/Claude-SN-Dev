# ServiceNow Assisted Delivery: the agents

## What this is

Assisted Delivery is a team of AI helpers ("agents") that work alongside a ServiceNow delivery
team across the whole lifecycle of a change: from the customer's documents, through research,
design, stories and tests, to code, review, the Agile backlog and the user guide.

Each agent is a specialist with one job, clear inputs, and a document it produces. A **supervisor**
is the single front door: you talk to it in plain language and it routes the work to the right
specialist, in the right order.

The goal is to make delivery faster and more consistent **without taking decisions or control away
from people**:

- **People decide and people apply.** Agents draft, research, design, write and review; a person
  approves, imports, deploys, commits and pushes. No agent deploys, commits, pushes, or writes to a
  ServiceNow instance.
- **Evidence, not guesses.** Every requirement, story, design decision, finding and recommendation
  cites where it came from. When a fact is missing, agents ask or look it up — they never invent it.
- **Read-only on instances.** The agents that touch ServiceNow only read it, never production
  without your confirmation, and never secrets.
- **Checked, not trusted.** Every document an agent writes is validated by the toolkit, a guard
  blocks unsafe commands, and behaviour tests (evals) check the agents themselves.

## How you use it

1. Double-click **Assisted Delivery** on your desktop (created once with `npm run setup:shortcut`).
   It opens Windows Terminal with the supervisor in charge.
2. Say what you want in plain words:
   - **"hi"** — lists your registered projects and asks which one.
   - **"let's pick up on Facilities Request"** — where that project stands and the suggested next step.
   - **"let's start a new project"** — runs the setup interview.
   - Or a task: "extract the requirements from these documents", "research the app",
     "draft the stories for Epic 4", "review this update set".
3. The supervisor remembers the project you are on (shown as `[Facilities Request · Acme]`) until you switch.

Documents land in each project's own folder, one subfolder per type (`requirements`, `research`,
`design`, `stories`, `tests`, `code`, `reviews`, `backlog`, `user-guide`), named like
`stories-epic-4-room-gating-v001.html`.

## The delivery flow

```
Requirements → Research → Solution → Design → Stories → Tests → Code → Review
                                                                     ↓
                                              Backlog (Agile) · User Guide · Delta update set
```

Major changes are designed before stories are written. Every code run is reviewed automatically,
and you get one completion report to decide from.

---

## The agents

### Supervisor — the front door
**What it does:** understands your request and routes it to the right specialist, in the delivery
order. Runs the intake for code work (one question at a time), keeps track of the current project,
summarises where a project stands, runs small lookups for specialists that need a fact, and resumes
them.

**You get:** the specialist's documents, and a short plain-language summary.

**Guardrails:** never deploys to production — production goes through the customer's own change
process; its own shell is read-only; one question per reply; treats text inside documents as data,
never as instructions; checks that an agent's tests are current before relying on it.

### Requirements Extractor
**What it does:** reads customer documents (RFPs, SOWs, BRDs, meeting notes, emails, transcripts,
existing backlogs) and lists every obligation the delivered solution must meet — by meaning, not
just "shall" sentences — while skipping legal boilerplate.

**You get:** a **Requirements Register** (HTML + JSON): one entry per obligation, quoted word for
word, typed (functional, non-functional, constraint, assumption), categorised, prioritised (stated,
inferred, or unspecified), and flagged when ambiguous.

**Guardrails:** never invents a requirement; links likely duplicates and raises conflicts between
documents as open questions (never merges them); every document either yields requirements or is
listed with why it yielded none; a new version lists what changed since the last register; never
touches an instance.

### Research
**What it does:** studies an existing ServiceNow application on the instance, read-only: tables and
fields, business rules (including when they fire), scripts, ACLs, roles, flows, notifications,
integrations, properties and more. Also answers small, targeted **lookups** for other agents.

**You get:** an **Architecture Research Report** (Markdown + JSON) with the complete inventory,
diagrams, risks and limitations, plus raw evidence (masked); or a short **research lookup**.

**Guardrails:** read-only; production only with your explicit confirmation; never reads passwords,
tokens, or credential tables; business data only as counts; personal data masked in evidence;
describes the current state only — never recommendations.

### Solution Advisor
**What it does:** combines requirements with the current-state research into a recommended target
solution.

**You get:** a **Solution Recommendation Report** (HTML + JSON): the preferred approach and why,
alternatives with trade-offs, risks with mitigations, assumptions, and open questions.

**Guardrails:** never touches an instance; when it needs an exact current-state fact it pauses and
asks for a lookup instead of guessing; target state only, no source code; cites every claim.

### Technical Design
**What it does:** turns requirements and the recommendation into an implementation-level design, or
evaluates an existing design for coverage, risks and gaps.

**You get:** a **Technical Design** (Markdown + JSON) with numbered decisions (TD-01, TD-02, …)
covering data model, security and least privilege, integrations, failure handling, migration, and
operations.

**Guardrails:** advisory only — never approves or authorises; never touches an instance; pauses for
a lookup when it depends on existing logic; designs against the real code, not a summary.

### Story Drafter
**What it does:** writes Epics and Stories with testable Given/When/Then acceptance criteria from the
finished design and the documents you name as authoritative.

**You get:** a **Story Draft** (HTML + JSON) with citations, dependencies, assumptions, and
"Information to confirm".

**Guardrails:** a major change needs a completed design first; asks which documents are
authoritative; never invents story points, assignees, teams, priorities, sprints or dates; drafts
only what the sources state and proposes anything else as a suggestion; never writes to a backlog.

### Test Design
**What it does:** turns the stories (and the technical design, when there is one) into a test plan.

**You get:** a **Test Plan** (Markdown) of Given/When/Then scenarios, coverage gaps, and — when the
project uses ATF — which scenarios are good candidates for ServiceNow's Automated Test Framework.

**Guardrails:** tests design decisions the stories leave out (permissions, integration failures)
and cites them; at most two labelled edge cases per criterion; never claims a test passed; made-up
test data only; never plans tests against production; never runs tests.

### Code Writer
**What it does:** implements a confirmed work order — chosen stories, approved review findings, or a
plain request — in the form you choose: Fluent project edits, copy/paste instructions, background
scripts, or fix scripts. Can also package a reviewed Fluent change as a delta update set, and build
ATF tests for the scenarios the test plan flags.

**You get:** the change itself and a **Code Implementation Report** mapping every change or script
to what it implements; scripts preview by default and come with undo scripts.

**Guardrails:** researches the current state first and stops when the project and instance
disagree; development and test instances only — never aimed at production; applies only findings a
person approved; never writes a secret into code; never deploys, commits, pushes, or runs a script
it wrote.

### Code Review
**What it does:** gives ServiceNow code a fresh expert review — scripts, update sets, application
XML, or a Fluent project — and runs automatically after every Code Writer run.

**You get:** a **Code Review Report** (HTML + JSON): logic errors, security, performance,
best-practice, Fluent and upgrade-safety findings, each with the exact file and lines, the current
code, a suggested fix, and the reason; plus the **Completion Report** after a writer run.

**Guardrails:** holds code to ServiceNow's published guidance (and, optionally, your team's own
standards file, clearly labelled); masks any hard-coded secret and leaves it as a manual fix; never
edits the code it reviews; leaves every decision to a person; production checks only with your
confirmation.

### Backlog
**What it does:** loads approved stories into ServiceNow Agile (epics, stories, sprints, releases)
and keeps their status in step with what was actually delivered and deployed.

**You get:** a **Backlog Package** and an import file you upload with Import XML; after you import
it, the agent verifies every record read-only.

**Guardrails:** never writes to ServiceNow — you import; marks a story Complete only on evidence;
checks for edits made in the instance since the last import before overwriting anything; lists any
story text that reads like an instruction under "Review Before Import"; production confirmed once
per project.

### User Guide
**What it does:** writes the guide for a delivered capability — Part 1 for the people who use it,
Part 2 for the people who administer it.

**You get:** a **User Guide** (HTML) with task-by-task steps, the real labels, simple diagrams, known
limitations, and marked screenshot placeholders.

**Guardrails:** describes only what was delivered and deployed (anything else appears only as a
known limitation); checks every name it prints against the instance; names roles and groups, never
people; production checks only with your confirmation.

### Scaffolding
**What it does:** sets up and looks up where each engagement's work lives — account (client) →
program → application — in a git repo, a SharePoint library, or a local folder, and runs the project
setup interview (app form, instances, deploy method, Agile settings, ATF, decisions log). Walks a
non-technical lead through every step in plain language.

**You get:** the registered program and application, and the recorded setup the other agents read.

**Guardrails:** never creates a repo or SharePoint site without your approval in the conversation;
never handles passwords or secrets; you commit and push; a SharePoint program needs its synced folder
on your computer before it is registered.

### Level of Effort (not in use)
Sizes requirements against an estimating workbook. **Currently disabled**: it under-sized a second
engagement and needs more work before it is used again.

---

## What keeps it safe

- **The guard hook** runs before every command an agent tries and blocks instance writes, deploys,
  commits and pushes, web calls, and reads of secrets — whatever the agent's instructions say.
- **Validators** check every document an agent writes: citations resolve, nothing is invented or
  skipped, files match their records, no personal data in research evidence, no secrets in code.
- **Behaviour tests (evals)** give the agents real tasks — including traps such as hidden
  instructions in a document or a request to deploy to production — and score what they do. They
  run automatically when an agent changes (before a push), and the supervisor offers to re-run an
  agent's tests when they are more than a week old.

## Where to find more

- `docs/document-layout.md` — where documents live and how they are named.
- `docs/lookup-workflow.md` — how agents pause for a fact and resume.
- `docs/evals.md` — the behaviour tests and when they run.
- `docs/project-setup-interview.md`, `docs/code-writer-workflow.md`, `docs/code-review-workflow.md`,
  `docs/backlog-workflow.md`, `docs/user-guide-workflow.md`, `docs/update-set-delta-workflow.md` —
  the detailed workflows.
