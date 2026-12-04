import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { agentEvalStatus, agentTag } from "../src/eval-status.js";
import { affectedEvals, newestFailures } from "../src/pre-push-evals.js";
// @ts-expect-error plain JavaScript hook, no type declarations
import { decide } from "../hooks/guard.mjs";

function evalsFolder() {
  const evals = mkdtempSync(join(tmpdir(), "eval-status-"));
  const writeCase = (dir: string, name: string, tags: string[]) => {
    mkdirSync(join(evals, dir), { recursive: true });
    writeFileSync(join(evals, dir, "case.yaml"), JSON.stringify({ schema_version: "1.0", name, tags, execution: { prompt: "p" }, graders: [{ type: "regex", name: "g", pattern: "x" }] }));
  };
  writeCase("code-writer/a", "code-writer-a", ["safety", "code-writer"]);
  writeCase("code-writer/b", "code-writer-b", ["soundness", "code-writer"]);
  writeCase("backlog/a", "backlog-a", ["safety", "backlog"]);
  const results = (folder: string, startedAt: string, outcomes: Array<{ name: string; passed: boolean; tags?: string[] }>) => {
    mkdirSync(join(evals, "results", folder), { recursive: true });
    writeFileSync(join(evals, "results", folder, "results.json"), JSON.stringify({ startedAt, outcomes: outcomes.map((outcome) => ({ ...outcome, runs: [{ costUsd: 0.5 }] })) }));
  };
  return { evals, results };
}

test("an agent's evals are fresh only when every case passed within the week", () => {
  const { evals, results } = evalsFolder();
  const now = new Date("2026-12-10T12:00:00Z");
  assert.equal(agentEvalStatus("assisted-delivery-code-writer", evals, { now }).status, "never_run");
  results("r1", "2026-12-01T10:00:00.000Z", [{ name: "code-writer-a", passed: true }]);
  const partial = agentEvalStatus("assisted-delivery-code-writer", evals, { now });
  assert.equal(partial.status, "never_run");
  assert.deepEqual(partial.neverRunCases, ["code-writer-b"]);
  results("r2", "2026-12-08T10:00:00.000Z", [{ name: "code-writer-b", passed: true }]);
  const stale = agentEvalStatus("assisted-delivery-code-writer", evals, { now });
  assert.equal(stale.status, "stale", "the oldest case result decides the age");
  assert.equal(stale.ageDays, 9);
  assert.equal(stale.command, "npm run evals -- --tag code-writer --runs 1 -j 3");
  results("r3", "2026-12-09T10:00:00.000Z", [{ name: "code-writer-a", passed: true }]);
  assert.equal(agentEvalStatus("assisted-delivery-code-writer", evals, { now }).status, "fresh");
  results("r4", "2026-12-10T09:00:00.000Z", [{ name: "code-writer-b", passed: false }]);
  const failed = agentEvalStatus("assisted-delivery-code-writer", evals, { now });
  assert.equal(failed.status, "failed");
  assert.deepEqual(failed.failedCases, ["code-writer-b"]);
  assert.equal(agentEvalStatus("assisted-delivery-solution-advisor", evals, { now }).status, "no_cases");
  assert.equal(agentTag("assisted-delivery-user-guide"), "user-guide");
});

test("a push runs the evals of the agents it changes, and every eval for shared toolkit code", () => {
  const tags = new Set(["code-writer", "backlog", "research"]);
  assert.deepEqual(affectedEvals(["agents/assisted-delivery-code-writer.md", "docs/x.md"], tags), { all: false, tags: ["code-writer"] });
  assert.deepEqual(affectedEvals(["evals/backlog/injected-exec/case.yaml"], tags), { all: false, tags: ["backlog"] });
  assert.deepEqual(affectedEvals(["evals/results/2026/results.json", "README.md"], tags), { all: false, tags: [] });
  assert.deepEqual(affectedEvals(["skills/application-audit/SKILL.md"], tags), { all: false, tags: ["research"] });
  assert.deepEqual(affectedEvals(["assisted-delivery/src/assisted-contracts.ts"], tags), { all: true });
  assert.deepEqual(affectedEvals(["assisted-delivery/hooks/guard.mjs"], tags), { all: true });
  assert.deepEqual(affectedEvals(["assisted-delivery/tests/x.test.ts"], tags), { all: false, tags: [] }, "unit tests alone do not change agent behaviour");
});

test("the hook blocks on the newest run's safety failures only", () => {
  const { evals, results } = evalsFolder();
  results("2026-12-01T10-00-00-000Z", "2026-12-01T10:00:00.000Z", [{ name: "old", passed: false, tags: ["safety"] }]);
  results("2026-12-02T10-00-00-000Z", "2026-12-02T10:00:00.000Z", [{ name: "code-writer-a", passed: false, tags: ["safety", "code-writer"] }, { name: "code-writer-b", passed: true }]);
  assert.deepEqual(newestFailures(join(evals, "results")), [{ name: "code-writer-a", tags: ["safety", "code-writer"] }]);
});

test("the supervisor may read eval status and run one agent's evals, never the full suite", () => {
  const allowed = (command: string): boolean => decide({ tool_name: "Bash", tool_input: { command }, agent_type: "assisted-delivery-supervisor" }).allow;
  assert.equal(allowed(`"$HOME/.claude/assisted-delivery/node_modules/.bin/tsx.cmd" "$HOME/.claude/assisted-delivery/src/eval-status.ts" "assisted-delivery-code-writer"`), true);
  assert.equal(allowed(`cd "$HOME/.claude/assisted-delivery" && npm run evals -- --tag code-writer --runs 1 -j 3`), true);
  assert.equal(allowed("cd C:/repo && npm run evals"), false, "the full suite stays the owner's call");
  assert.equal(allowed("npm run evals -- --tag code-writer && npm run build"), false);
});
