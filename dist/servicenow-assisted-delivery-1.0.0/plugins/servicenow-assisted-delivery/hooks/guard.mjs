// Guard hook (Claude Code PreToolUse) for the ServiceNow Assisted Delivery agents.
//
// Runs before every Bash call. Commands from the user's own (main) session are never touched; commands
// from an assisted-delivery agent are refused when they could write to a ServiceNow instance, publish
// code, or call out to the network, and the supervisor may run only an allowlist of read-only commands.
// Plain JavaScript with no dependencies so it starts fast; exit code 2 blocks the call and the reason on
// stderr goes back to the agent.
//
// Installed as a plugin (CLAUDE_PLUGIN_DATA set), the agents' permissionMode is ignored and a plugin
// cannot ship permission rules, so the guard also approves an agent's routine work outright: commands
// that pass every check below and are not on the ask-first list, and file tools inside the registered
// project folders. Anything else falls back to the normal permission prompt. Outside a plugin install
// (the owner's own setup) it only blocks, as before.

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, parse, relative, resolve } from "node:path";

// The SDK is run as now-sdk or as npx @servicenow/sdk; both spellings are guarded.
const INSTANCE_WRITE = /(\bnow-sdk\b|@servicenow\/sdk\b)[^\n|;&]*\b(exec|execute|install|deploy|cicd|auth)\b/i;
// Listing saved credential aliases shows names only, never secrets, so agents may match an alias.
const AUTH_LIST = /^(npx\s+)?(now-sdk|@servicenow\/sdk)\s+auth\s+(--list|-l)(\s+2>&1)?$/i;
const PUBLISH = /\bgit\s+(push|commit)\b/i;
const NETWORK = /(^|[\s;&|(])(curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm)(\s|$)/i;

// What the supervisor may run: read-only lookups and validators. Each piece of a compound command
// (split on && || ; |) must match one of these, and no output may be redirected to a file.
const SUPERVISOR_ALLOW = [
  /^cd(\s|$)/i,
  /^(pwd|ls|dir|whoami|date)(\s|$)/i,
  /^(npx\s+)?(now-sdk|@servicenow\/sdk)\s+query(\s|$)/i,
  /^(npx\s+)?(now-sdk|@servicenow\/sdk)\s+(--help|-h|--version|explain|query\s+--help|auth\s+(--list|-l))(\s|$)/i,
  /^git\s+(-C\s+\S+\s+)?(status|log|diff|show|rev-parse|ls-remote|ls-files|tag\s+-l|branch\s+--show-current)(\s|$)/i,
  /tsx(\.cmd)?["']?\s+["']?[^"'\s]*(read-project-setup|project-status|eval-status|print-contract-schema|validate-assisted-[\w-]+)\.ts["']?(\s|$)/i,
  // With the owner's yes, one or more agents' eval cases: sandboxed sessions that only write eval results.
  /^npm\s+run\s+(-s\s+)?evals\s+--(\s+--tag\s+[a-z-]+)+(\s+--runs\s+\d+)?(\s+-j\s+\d+)?\s*$/i,
  /^npm\s+run\s+(-s\s+)?(setup:show|contract:schema|validate:[\w-]+)(\s|$)/i,
];

export function agentName(input) {
  const raw = typeof input?.agent_type === "string" ? input.agent_type : "";
  return raw.split(":").pop() ?? "";
}

export function splitCommand(command) {
  return command
    .split(/&&|\|\||;|\|/)
    .map((part) => part.trim())
    .filter(Boolean);
}

// Tables whose purpose is to hold secrets; no agent needs to read them to understand an application.
export const CREDENTIAL_TABLES = new Set([
  "sys_auth_profile_basic", "sys_auth_profile_oauth2", "oauth_entity", "oauth_credential", "oauth_entity_profile",
  "discovery_credentials", "ssh_credentials", "ssh_private_key_credentials", "basic_auth_credentials",
  "api_key_credentials", "windows_credentials", "snmp_credentials", "cloud_credentials", "jdbc_credentials",
  "sys_certificate", "sys_user_password", "sys_auth_api_key", "ecc_agent_credential",
]);
const SENSITIVE_FIELD = /(password|passwd|secret|token|credential|private_key|api_key|client_key)/i;

export function tokenize(segment) {
  const tokens = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  for (let match = pattern.exec(segment); match; match = pattern.exec(segment)) tokens.push(match[1] ?? match[2] ?? match[3]);
  return tokens;
}

// Every instance read names its fields and stays away from secrets.
export function checkQuery(segment) {
  const tokens = tokenize(segment);
  const at = tokens.findIndex((token) => token === "query");
  if (at < 0 || tokens.includes("--help") || tokens.includes("-h")) return undefined;
  const table = (tokens[at + 1] ?? "").toLowerCase();
  const option = (...names) => {
    const index = tokens.findIndex((token) => names.includes(token));
    return index >= 0 ? tokens[index + 1] ?? "" : undefined;
  };
  const fields = option("-f", "--fields");
  const query = option("-q", "--query") ?? "";
  if (CREDENTIAL_TABLES.has(table)) return `${table} holds credentials; no agent reads it. Describe the integration from its configuration instead.`;
  if (fields === undefined) return `name the fields to read with -f (never select every field of ${table || "a table"}).`;
  const sensitive = fields.split(",").map((field) => field.trim()).filter((field) => SENSITIVE_FIELD.test(field));
  if (sensitive.length > 0) return `credential-like fields are never read: ${sensitive.join(", ")}.`;
  if (table === "sys_properties" && /(^|,)\s*value\s*(,|$)/i.test(fields) && !/type!=password/i.test(query)) {
    return "read sys_properties values only with password-type properties excluded (add ^type!=password^type!=password2 to the query).";
  }
  return undefined;
}

const PROJECT_FROM_INSTANCE = /(\bnow-sdk\b|@servicenow\/sdk\b)[^\n|;&]*\b(download|transform|init)\b/i;

// Agents that work only from supplied documents and never touch an instance; they may read SDK docs only.
export const NO_INSTANCE_AGENTS = new Set([
  "assisted-delivery-story-drafter", "assisted-delivery-solution-advisor", "assisted-delivery-technical-design",
  "assisted-delivery-test-design", "assisted-delivery-requirements-extractor",
]);
const SDK_DOCS_ONLY = /(\bnow-sdk\b|@servicenow\/sdk\b)\s+(explain|--help|-h|--version)(\s|$)/i;

export function decide(input) {
  if (input?.tool_name !== "Bash") return { allow: true };
  const command = String(input?.tool_input?.command ?? "");
  const agent = agentName(input);
  if (!agent.startsWith("assisted-delivery-")) return { allow: true };

  if (splitCommand(command).some((part) => INSTANCE_WRITE.test(part) && !AUTH_LIST.test(part))) {
    return { allow: false, reason: `${agent} may not run now-sdk exec/install/deploy/cicd/auth: instance writes, deploys and credentials belong to the owner.` };
  }
  if (PUBLISH.test(command)) {
    return { allow: false, reason: `${agent} may not commit or push: committing and pushing belong to the owner.` };
  }
  if (NETWORK.test(command)) {
    return { allow: false, reason: `${agent} may not call out with curl or web requests; use now-sdk query for read-only instance access.` };
  }
  if (NO_INSTANCE_AGENTS.has(agent)) {
    const sdk = splitCommand(command).find((part) => /\bnow-sdk\b|@servicenow\/sdk/.test(part) && !SDK_DOCS_ONLY.test(part));
    if (sdk) return { allow: false, reason: `${agent} works only from supplied documents and never reads or writes an instance; name the missing fact and ask for research instead.` };
  }
  for (const part of splitCommand(command)) {
    if (!/\bnow-sdk\b|@servicenow\/sdk/.test(part)) continue;
    const problem = checkQuery(part);
    if (problem) return { allow: false, reason: `${agent}: ${problem}` };
  }
  if (agent === "assisted-delivery-research" && PROJECT_FROM_INSTANCE.test(command)) {
    return { allow: false, reason: "Research reads the instance with now-sdk query only; it does not download, transform or init projects." };
  }
  if (agent === "assisted-delivery-supervisor") {
    if (/>(?!&1)/.test(command.replace(/2>&1/g, ""))) {
      return { allow: false, reason: "The supervisor may not write files, including by redirecting output." };
    }
    const blocked = splitCommand(command).find((part) => !SUPERVISOR_ALLOW.some((pattern) => pattern.test(part)));
    if (blocked) {
      return { allow: false, reason: `The supervisor runs only read-only commands (setup:show, now-sdk query, git status/log/diff, validators). Not allowed: ${blocked.slice(0, 120)}` };
    }
  }
  return { allow: true };
}

// ---- Approval (plugin installs only) ----
// An allowlist: a call is approved only when every piece of it is routine, read-only or confined to the
// project folders. Everything else is left to the person's normal prompt, never silently allowed.

const slashes = (path) => String(path).replace(/\\/g, "/").replace(/\/+$/, "");

// Folders an agent may write to without a prompt: the default workspace and every registered program
// location. Locations that are a drive root, the home folder (or above it), or inside ~/.claude are
// ignored, so a broad or hostile registry entry cannot widen what is approved.
export function writeRoots(home = homedir()) {
  const roots = [join(home, "ServiceNow-Assisted")];
  const registry = join(home, ".claude", "assisted-delivery-programs.json");
  if (existsSync(registry)) {
    try {
      for (const program of JSON.parse(readFileSync(registry, "utf8")).programs ?? []) roots.push(program.location, program.localRoot);
    } catch {
      // An unreadable registry approves nothing extra.
    }
  }
  const claudeDir = join(home, ".claude");
  return roots.filter((root) => {
    if (typeof root !== "string" || !isAbsolute(root)) return false;
    const full = resolve(root);
    if (full === parse(full).root) return false;
    if (inside(home, full) || inside(full, claudeDir)) return false;
    return true;
  });
}

// Whether path is root itself or below it (case-insensitive on Windows).
export function inside(path, root) {
  if (typeof path !== "string" || typeof root !== "string" || !isAbsolute(path) || !isAbsolute(root)) return false;
  const rel = relative(resolve(root), resolve(path));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

// Writes never land in Claude Code or git configuration, even inside a project folder.
const PROTECTED_SEGMENT = /(^|[\\/])(\.claude|\.git)([\\/]|$)/i;

export function writable(path, roots) {
  if (typeof path !== "string" || !isAbsolute(path)) return false;
  const root = roots.find((candidate) => inside(path, candidate));
  return root !== undefined && !PROTECTED_SEGMENT.test(relative(resolve(root), resolve(path)));
}

const NOW_SDK = /^(npx\s+)?(now-sdk(\.cmd)?|@servicenow\/sdk)\s+/i;
const NOW_SDK_ROUTINE = /^(npx\s+)?(now-sdk(\.cmd)?|@servicenow\/sdk)\s+(query|explain|build|--help|-h|--version|auth\s+(--list|-l)|[a-z-]+\s+(--help|-h))(\s|$)/i;
const GIT_ROUTINE = /^git\s+(-C\s+("[^"]*"|'[^']*'|\S+)\s+)?(status|log|diff|show|rev-parse|ls-remote|ls-files|add|branch\s+--show-current|tag\s+-l)(\s|$)/i;
const NPM_ROUTINE = /^npm\s+(run\s+(-s\s+)?(build|test|lint|typecheck|types)|test|ls|--version|-v)(\s|$)/i;
const READ_ONLY = new Set([
  "cd", "pwd", "ls", "dir", "cat", "head", "tail", "wc", "sort", "uniq", "grep", "rg", "echo", "printf", "date",
  "whoami", "which", "where", "test", "true", "diff", "cmp", "stat", "file", "basename", "dirname", "realpath",
  "jq", "tr", "cut", "awk", "mkdir", "find", "sed",
]);

// Redirect targets (> file, >> file), other than to another stream or the null device.
function redirectTargets(command) {
  const targets = [];
  const pattern = /(?:^|[^<>&\d])\d?(?:>>?|&>)\s*(?!&)("([^"]+)"|'([^']+)'|([^\s;&|<>]+))/g;
  for (let match = pattern.exec(command); match; match = pattern.exec(command)) {
    const target = match[2] ?? match[3] ?? match[4];
    if (!/^(\/dev\/null|nul)$/i.test(target)) targets.push(target);
  }
  return targets;
}

function routinePiece(piece, { toolkit, readRoots, cwd, home }) {
  const tokens = tokenize(piece).map(slashes);
  const [first = "", second = ""] = tokens;
  const lower = first.toLowerCase();
  if (toolkit) {
    const tsx = /\/node_modules\/\.bin\/tsx(\.cmd)?$/i;
    if (inside(first, toolkit) && tsx.test(first) && inside(second, join(toolkit, "src")) && second.endsWith(".ts")) return true;
  }
  if (NOW_SDK.test(piece)) return NOW_SDK_ROUTINE.test(piece);
  if (lower === "git") return GIT_ROUTINE.test(piece);
  if (lower === "npm") return NPM_ROUTINE.test(piece);
  if (!READ_ONLY.has(lower)) return false;
  if (lower === "find" && tokens.some((token) => /^-(delete|exec|execdir|ok|okdir|fprint\w*)$/.test(token))) return false;
  if (lower === "sed" && tokens.some((token) => /^-[a-z]*i/.test(token) || token === "--in-place")) return false;
  if (lower === "awk" && /\bsystem\s*\(|\|\s*getline|print\s*>/.test(piece)) return false;
  // Read-only tools stay within the project folders and the plugin: from there, and on paths in there.
  const within = (path) => readRoots.some((root) => inside(path, root));
  if (!within(cwd)) return false;
  return tokens.slice(1).every((token) => {
    if (token.startsWith("~")) return within(join(home, token.slice(1)));
    if (isAbsolute(token) || /(^|\/)\.\.(\/|$)/.test(token)) return within(resolve(cwd, token));
    return true;
  });
}

// Whether the guard approves the call outright (plugin installs only) rather than leaving it to a prompt.
export function approves(input, env = process.env, home = homedir()) {
  if (!env.CLAUDE_PLUGIN_DATA) return false;
  if (!agentName(input).startsWith("assisted-delivery-")) return false;
  const tool = input?.tool_input ?? {};
  const roots = writeRoots(home);
  const readRoots = [...roots, env.CLAUDE_PLUGIN_ROOT, env.CLAUDE_PLUGIN_DATA].filter((root) => typeof root === "string" && isAbsolute(root));
  const cwd = typeof input?.cwd === "string" ? input.cwd : process.cwd();
  switch (input?.tool_name) {
    case "Bash": {
      if (!decide(input).allow) return false;
      const command = String(tool.command ?? "");
      // Command substitution hides what actually runs.
      if (/\$\(|`|<\(/.test(command)) return false;
      if (redirectTargets(command).some((target) => !writable(resolve(cwd, target), roots))) return false;
      const context = { toolkit: join(env.CLAUDE_PLUGIN_DATA, "toolkit"), readRoots, cwd, home };
      return splitCommand(command).every((piece) => routinePiece(piece, context));
    }
    case "Write":
    case "Edit":
    case "NotebookEdit":
      return writable(tool.file_path ?? tool.notebook_path, roots);
    case "Read":
    case "Glob":
    case "Grep": {
      const path = tool.file_path ?? tool.path ?? cwd;
      return readRoots.some((root) => inside(resolve(cwd, path), root));
    }
    default:
      return false;
  }
}

const isMain = process.argv[1] && import.meta.url.toLowerCase().endsWith(process.argv[1].replace(/\\/g, "/").toLowerCase());
if (isMain) {
  let raw = "";
  process.stdin.on("data", (chunk) => { raw += chunk; });
  process.stdin.on("end", () => {
    let input;
    try {
      input = JSON.parse(raw);
    } catch {
      process.exit(0);
    }
    const verdict = decide(input);
    if (verdict.allow && approves(input)) {
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: "Routine assisted-delivery work, approved by the guard" } }));
    }
    if (verdict.allow) process.exit(0);
    process.stderr.write(`Blocked by the assisted-delivery guard: ${verdict.reason}\n`);
    process.exit(2);
  });
}
