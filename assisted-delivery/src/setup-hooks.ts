import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDirectExecution } from "./direct-execution.js";
import { findRepoRoot } from "./run-evals.js";

// Turns on the repo's git hooks (.githooks/pre-push runs the evals a push affects). Git does not copy
// hook settings with a clone, so each clone runs this once.
if (isDirectExecution(import.meta.url, process.argv[1])) {
  try {
    const toolkitDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const repoRoot = findRepoRoot([process.env.EVAL_REPO_ROOT, process.cwd(), resolve(toolkitDir, ".."), join(homedir(), "Claude-SN-Dev")]);
    if (!existsSync(join(repoRoot, ".githooks", "pre-push"))) throw new Error(`No .githooks/pre-push in '${repoRoot}'.`);
    const result = spawnSync("git", ["-C", repoRoot, "config", "core.hooksPath", ".githooks"], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(result.stderr.trim() || "git config failed");
    process.stdout.write(`Git hooks on for ${repoRoot}: every push now runs the evals for the agents it changes (git push --no-verify skips them).\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
