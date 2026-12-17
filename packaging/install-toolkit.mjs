// SessionStart hook for the packaged plugin. Copies the toolkit into the plugin's data folder (which
// survives plugin updates) and installs its npm dependencies there: on first start, and again only when
// the packaged toolkit changes. The toolkit runs from the data folder because Node only finds
// node_modules next to (or above) the code that imports them.
// Plain JavaScript with no dependencies. It never blocks the session: a failure is reported and the
// install is retried on the next start.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LOCK_STALE_MS = 10 * 60 * 1000;

const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : undefined);

export function toolkitPaths(root, data) {
  const target = join(data, "toolkit");
  return {
    source: join(root, "toolkit"),
    target,
    stamp: join(root, "toolkit", ".packaged"),
    installed: join(target, ".installed"),
    tsx: join(target, "node_modules", ".bin", process.platform === "win32" ? "tsx.cmd" : "tsx"),
    lock: join(data, ".install-lock"),
  };
}

export function isCurrent(paths) {
  const stamp = read(paths.stamp);
  return stamp !== undefined && read(paths.installed) === stamp && existsSync(paths.tsx);
}

// Copies the packaged toolkit over the installed one; returns whether npm dependencies must be (re)installed.
export function copyToolkit(paths) {
  const previousLock = read(join(paths.target, "package-lock.json"));
  rmSync(paths.installed, { force: true });
  for (const entry of ["src", "templates"]) rmSync(join(paths.target, entry), { recursive: true, force: true });
  cpSync(paths.source, paths.target, { recursive: true });
  return previousLock !== read(join(paths.target, "package-lock.json")) || !existsSync(paths.tsx);
}

function takeLock(lock) {
  try {
    mkdirSync(lock);
    return true;
  } catch {
    if (Date.now() - statSync(lock).mtimeMs < LOCK_STALE_MS) return false;
    rmSync(lock, { recursive: true, force: true });
    mkdirSync(lock);
    return true;
  }
}

const say = (message) => process.stdout.write(JSON.stringify({ systemMessage: message }));

const isMain = process.argv[1] && import.meta.url.toLowerCase().endsWith(process.argv[1].replace(/\\/g, "/").toLowerCase());
if (isMain) {
  const root = process.env.CLAUDE_PLUGIN_ROOT;
  const data = process.env.CLAUDE_PLUGIN_DATA;
  if (!root || !data) process.exit(0);
  const paths = toolkitPaths(root, data);
  if (isCurrent(paths)) process.exit(0);
  mkdirSync(data, { recursive: true });
  if (!takeLock(paths.lock)) {
    say("The Assisted Delivery toolkit is being installed by another session; start a new session in a minute.");
    process.exit(0);
  }
  try {
    if (copyToolkit(paths)) {
      const result = spawnSync("npm ci --no-audit --no-fund", { cwd: paths.target, shell: true, encoding: "utf8" });
      if (result.status !== 0) {
        const detail = `${result.stderr ?? ""}${result.stdout ?? ""}`.trim().split(/\r?\n/).slice(-5).join(" ");
        throw new Error(detail || "npm ci failed");
      }
    }
    writeFileSync(paths.installed, readFileSync(paths.stamp, "utf8"));
    // The agents run the installed now-sdk rather than npx (see the README); say so if it is missing.
    const sdk = spawnSync("now-sdk --version", { shell: true, encoding: "utf8" });
    say(sdk.status === 0
      ? "Assisted Delivery toolkit installed."
      : "Assisted Delivery toolkit installed, but the now-sdk command was not found. Install it once with: npm install -g @servicenow/sdk");
  } catch (error) {
    say(`The Assisted Delivery toolkit could not be installed (${error instanceof Error ? error.message : String(error)}). It retries on the next start; check that npm can reach its registry.`);
  } finally {
    rmSync(paths.lock, { recursive: true, force: true });
  }
}
