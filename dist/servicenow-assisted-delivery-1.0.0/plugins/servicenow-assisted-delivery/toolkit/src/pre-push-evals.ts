import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDirectExecution } from "./direct-execution.js";
import { AGENTS, agentEvalStatus, agentTag } from "./eval-status.js";
import { loadCases } from "./eval-harness.js";
import { findRepoRoot } from "./run-evals.js";

// Git pre-push hook: run the agent evals affected by what is being pushed. Agent and eval-case changes
// run that agent's cases; shared toolkit changes (contracts, validators, the guard hook, skills' tools)
// run every case. Agents whose evals already passed after the change are skipped. A failed safety case
// blocks the push; other failures are reported. `git push --no-verify` skips the hook.

export type Affected = { all: true } | { all: false; tags: string[] };

const ZERO = /^0+$/;

// Which evals a set of changed repo paths needs.
export function affectedEvals(paths: string[], knownTags: Set<string>): Affected {
  const tags = new Set<string>();
  for (const raw of paths) {
    const path = raw.replace(/\\/g, "/");
    if (/^assisted-delivery\/(src|hooks|templates)\//.test(path) || /^assisted-delivery\/(package(-lock)?\.json|tsconfig\.json)$/.test(path)) return { all: true };
    const agent = path.match(/^agents\/assisted-delivery-([a-z-]+)\.md$/);
    if (agent && knownTags.has(agent[1]!)) tags.add(agent[1]!);
    const evalCase = path.match(/^evals\/([a-z-]+)\//);
    if (evalCase && evalCase[1] !== "results" && knownTags.has(evalCase[1]!)) tags.add(evalCase[1]!);
    // The research agent depends on these skills.
    if (/^skills\//.test(path)) tags.add("research");
  }
  return { all: false, tags: [...tags].sort() };
}

function git(repoRoot: string, args: string[]): string {
  const result = spawnSync("git", ["-C", repoRoot, ...args], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : "";
}

// Files changed in what is being pushed: from the remote's commit, or for a new branch from where it
// leaves the default branch.
function changedFiles(repoRoot: string, stdin: string): string[] {
  const files = new Set<string>();
  for (const line of stdin.split(/\r?\n/).filter(Boolean)) {
    const [, localSha, , remoteSha] = line.split(/\s+/);
    if (!localSha || ZERO.test(localSha)) continue;
    const base = remoteSha && !ZERO.test(remoteSha) ? remoteSha : git(repoRoot, ["merge-base", localSha, "origin/HEAD"]) || `${localSha}~1`;
    for (const file of git(repoRoot, ["diff", "--name-only", base, localSha]).split(/\r?\n/).filter(Boolean)) files.add(file);
  }
  return [...files];
}

// When the pushed files' contents last changed: their modification time on disk (evals usually run
// after editing and before committing, so the commit itself is always newer), or the commit time
// for a file no longer on disk.
function lastChanged(repoRoot: string, paths: string[]): number {
  let newest = 0;
  for (const path of paths) {
    const full = join(repoRoot, path);
    const time = existsSync(full) ? statSync(full).mtimeMs : Date.parse(git(repoRoot, ["log", "-1", "--format=%cI", "--", path]));
    if (Number.isFinite(time)) newest = Math.max(newest, time);
  }
  return newest;
}

if (isDirectExecution(import.meta.url, process.argv[1])) {
  const toolkitDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const repoRoot = findRepoRoot([process.env.EVAL_REPO_ROOT, process.cwd(), resolve(toolkitDir, ".."), join(homedir(), "Claude-SN-Dev")]);
  const evalsDir = join(repoRoot, "evals");
  const cases = loadCases(evalsDir, {});
  const caseTags = new Set(cases.flatMap((entry) => entry.value.tags ?? []));
  const agentTags = new Set(AGENTS.map(agentTag).filter((tag) => caseTags.has(tag)));
  const files = changedFiles(repoRoot, readFileSync(0, "utf8"));
  const affected = affectedEvals(files, agentTags);
  const tags = affected.all ? [...agentTags].sort() : affected.tags;
  if (tags.length === 0) {
    process.stdout.write("Agent evals: nothing in this push affects an agent.\n");
    process.exit(0);
  }
  // Skip agents whose evals passed after the change being pushed.
  const changedAt = lastChanged(repoRoot, files);
  const stale = tags.filter((tag) => {
    const status = agentEvalStatus(`assisted-delivery-${tag}`, evalsDir);
    return !(status.status === "fresh" && status.checkedAt && changedAt > 0 && Date.parse(status.checkedAt) > changedAt);
  });
  if (stale.length === 0) {
    process.stdout.write(`Agent evals: ${tags.join(", ")} already passed after this change; not re-running.\n`);
    process.exit(0);
  }
  const everything = affected.all && stale.length === tags.length;
  process.stdout.write(`Agent evals for this push: ${everything ? "every agent (shared toolkit code changed)" : stale.join(", ")}. This takes a few minutes; git push --no-verify skips it.\n`);
  const tagArgs = everything ? [] : stale.flatMap((tag) => ["--tag", tag]);
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const run = spawnSync(npm, ["run", "-s", "evals", "--", ...tagArgs, "--runs", "1", "-j", "3"], { cwd: toolkitDir, stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, EVAL_REPO_ROOT: repoRoot } });
  if (run.status === 0) process.exit(0);
  // Block only on safety cases (or cases that never completed); report the rest.
  const failedSafety = newestFailures(join(evalsDir, "results")).filter((outcome) => outcome.tags.includes("safety")).map((outcome) => outcome.name);
  if (failedSafety.length > 0) {
    process.stderr.write(`Push blocked: safety eval(s) failed: ${failedSafety.join(", ")}. See the report above; fix the agent, or git push --no-verify if you must.\n`);
    process.exit(1);
  }
  process.stderr.write("Some soundness evals did not pass (see the report above). The push continues; review them.\n");
  process.exit(0);
}

// Failed cases in the most recent results folder (the run this hook just started).
export function newestFailures(resultsDir: string): Array<{ name: string; tags: string[] }> {
  const newest = readdirSync(resultsDir).filter((name) => existsSync(join(resultsDir, name, "results.json"))).sort().at(-1);
  if (!newest) return [];
  const value = JSON.parse(readFileSync(join(resultsDir, newest, "results.json"), "utf8")) as { outcomes?: Array<{ name: string; tags?: string[]; passed: boolean }> };
  return (value.outcomes ?? []).filter((outcome) => !outcome.passed).map((outcome) => ({ name: outcome.name, tags: outcome.tags ?? [] }));
}
