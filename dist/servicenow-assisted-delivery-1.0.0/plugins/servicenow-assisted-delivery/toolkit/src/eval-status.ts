import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDirectExecution } from "./direct-execution.js";
import { loadCases } from "./eval-harness.js";
import { findRepoRoot } from "./run-evals.js";

// How current each agent's evals are on this machine, so the supervisor can ask before relying on an
// agent whose behaviour has not been checked recently. Results stay local (evals/results is ignored).

export const DEFAULT_MAX_AGE_DAYS = 7;

export type EvalStatusKind = "fresh" | "stale" | "failed" | "never_run" | "no_cases";

export interface AgentEvalStatus {
  agent: string;
  tag: string;
  status: EvalStatusKind;
  cases: string[];
  // When the least recently checked of the agent's cases last ran (every case must be current).
  checkedAt: string | undefined;
  ageDays: number | undefined;
  failedCases: string[];
  neverRunCases: string[];
  estimate: { minutes: number; costUsd: number } | undefined;
  command: string | undefined;
}

interface RecordedOutcome {
  startedAt: string;
  passed: boolean;
  costUsd: number;
}

// The eval tag for an agent is its name without the toolkit prefix (assisted-delivery-code-writer -> code-writer).
export const agentTag = (agent: string): string => agent.replace(/^assisted-delivery-/, "");

// The latest recorded outcome of every case, across every local results folder.
export function latestOutcomes(resultsDir: string): Map<string, RecordedOutcome> {
  const latest = new Map<string, RecordedOutcome>();
  if (!existsSync(resultsDir)) return latest;
  for (const folder of readdirSync(resultsDir)) {
    const file = join(resultsDir, folder, "results.json");
    if (!existsSync(file)) continue;
    let value: { startedAt?: string; outcomes?: Array<{ name: string; passed: boolean; runs?: Array<{ costUsd?: number }> }> };
    try {
      value = JSON.parse(readFileSync(file, "utf8")) as typeof value;
    } catch {
      continue;
    }
    if (!value.startedAt || !Array.isArray(value.outcomes)) continue;
    for (const outcome of value.outcomes) {
      const prior = latest.get(outcome.name);
      if (prior && prior.startedAt >= value.startedAt) continue;
      const runs = outcome.runs ?? [];
      const costUsd = runs.length > 0 ? runs.reduce((sum, run) => sum + (run.costUsd ?? 0), 0) / runs.length : 0;
      latest.set(outcome.name, { startedAt: value.startedAt, passed: outcome.passed, costUsd });
    }
  }
  return latest;
}

export function agentEvalStatus(
  agent: string,
  evalsDir: string,
  options: { now?: Date; maxAgeDays?: number } = {},
): AgentEvalStatus {
  const now = options.now ?? new Date();
  const maxAgeDays = options.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS;
  const tag = agentTag(agent);
  const cases = loadCases(evalsDir, { tags: [tag] }).map((entry) => entry.value.name).sort();
  const base = { agent, tag, cases };
  if (cases.length === 0) {
    return { ...base, status: "no_cases", checkedAt: undefined, ageDays: undefined, failedCases: [], neverRunCases: [], estimate: undefined, command: undefined };
  }
  const latest = latestOutcomes(join(evalsDir, "results"));
  const neverRunCases = cases.filter((name) => !latest.has(name));
  const failedCases = cases.filter((name) => latest.get(name)?.passed === false);
  const dates = cases.flatMap((name) => (latest.get(name) ? [latest.get(name)!.startedAt] : [])).sort();
  const checkedAt = neverRunCases.length === 0 ? dates[0] : undefined;
  const ageDays = checkedAt ? Math.floor((now.getTime() - Date.parse(checkedAt)) / 86_400_000) : undefined;
  const status: EvalStatusKind =
    neverRunCases.length > 0 ? "never_run"
    : failedCases.length > 0 ? "failed"
    : ageDays !== undefined && ageDays > maxAgeDays ? "stale"
    : "fresh";
  // About three cases run at a time, each a few minutes; cost from what the cases cost last time.
  const known = cases.flatMap((name) => (latest.get(name) ? [latest.get(name)!.costUsd] : []));
  const perCase = known.length > 0 ? known.reduce((sum, cost) => sum + cost, 0) / known.length : 0.6;
  const estimate = { minutes: Math.max(5, Math.ceil(cases.length / 3) * 8), costUsd: Math.round(perCase * cases.length * 1.15 * 100) / 100 };
  return { ...base, status, checkedAt, ageDays, failedCases, neverRunCases, estimate, command: `npm run evals -- --tag ${tag} --runs 1 -j 3` };
}

export const AGENTS = [
  "assisted-delivery-supervisor", "assisted-delivery-research", "assisted-delivery-solution-advisor",
  "assisted-delivery-technical-design", "assisted-delivery-story-drafter", "assisted-delivery-test-design",
  "assisted-delivery-requirements-extractor", "assisted-delivery-scaffolding", "assisted-delivery-code-review",
  "assisted-delivery-code-writer", "assisted-delivery-backlog", "assisted-delivery-user-guide",
];

if (isDirectExecution(import.meta.url, process.argv[1])) {
  const args = process.argv.slice(2);
  const index = args.indexOf("--max-age-days");
  const maxAgeDays = index >= 0 ? Number(args[index + 1]) : DEFAULT_MAX_AGE_DAYS;
  const wanted = args.filter((arg, at) => !arg.startsWith("--") && at !== index + 1);
  // Inside an eval sandbox the agents are the thing being tested; never prompt for evals within an eval.
  if (process.env.ASSISTED_EVAL_SESSION === "1") {
    process.stdout.write(`${JSON.stringify({ status: "fresh", note: "inside an eval session; evals are not checked here" }, null, 2)}\n`);
    process.exit(0);
  }
  const toolkitDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  // A packaged (plugin) install ships no eval cases; the maintainer runs them before each release.
  if (existsSync(join(toolkitDir, ".packaged"))) {
    const status = { status: "fresh", note: "packaged install; evals are run by the maintainer before each release" };
    process.stdout.write(`${JSON.stringify(wanted.length === 1 ? status : [status], null, 2)}\n`);
    process.exit(0);
  }
  try {
    const repoRoot = findRepoRoot([process.env.EVAL_REPO_ROOT, process.cwd(), resolve(toolkitDir, ".."), join(homedir(), "Claude-SN-Dev")]);
    const agents = (wanted.length > 0 ? wanted : AGENTS).map((name) => (name.startsWith("assisted-delivery-") ? name : `assisted-delivery-${name}`));
    const result = agents.map((agent) => agentEvalStatus(agent, join(repoRoot, "evals"), { maxAgeDays }));
    process.stdout.write(`${JSON.stringify(wanted.length === 1 ? result[0] : result, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
