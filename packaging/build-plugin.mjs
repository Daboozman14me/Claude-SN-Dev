// Builds the installable plugin package for other people from the live agent, skill and toolkit files.
// The owner keeps working from ~/.claude as usual; this generates dist/ (a plugin marketplace folder, also
// zipped) with the paths and names an installed plugin needs. Never edit dist/ by hand; rebuild instead.
//
//   node packaging/build-plugin.mjs
//
// Plain JavaScript with no dependencies.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PLUGIN_NAME = "servicenow-assisted-delivery";
export const MARKETPLACE_NAME = "assisted-delivery";
const PREFIX = `${PLUGIN_NAME}:`;
const TOOLKIT = "${CLAUDE_PLUGIN_DATA}/toolkit";

// Toolkit files the agents run; tests, caches and dev-only folders stay behind.
const TOOLKIT_ENTRIES = ["src", "templates", "package.json", "package-lock.json", "tsconfig.json"];
// Docs about the owner's own machine and dev loop, not about using the agents.
const OWNER_DOCS = new Set(["octane-integration-design.md", "settings-permissions.md", "evals.md"]);

// The live files call the toolkit at ~/.claude/assisted-delivery; the plugin runs it from its data folder.
// (~/.claude/assisted-delivery-programs.json is the user's own project registry and stays where it is.)
const TOOLKIT_PATH = /(\$HOME|~)\/\.claude\/assisted-delivery(?![\w-])/g;

// Organisation policy may always ask before any npx command, and a hook approval cannot override an ask
// rule, so the packaged agents run the installed now-sdk (same commands and options) instead.
const NPX_SDK = /\bnpx\s+(@servicenow\/sdk|now-sdk)\b/g;
const SDK_NOTE = [
  "",
  "## Running the ServiceNow SDK",
  "",
  "Run the SDK as the installed `now-sdk` command (for example `now-sdk query ...` or",
  "`now-sdk explain ...`), never as `npx @servicenow/sdk` or `npx now-sdk`, even where the now-sdk skill",
  "shows npx. The subcommands and options are the same.",
  "",
].join("\n");

// Plugin agents and skills are registered as plugin:name, and the Agent tool does not resolve bare names.
export function rewriteMarkdown(text, { agents, skills }) {
  let out = text.replace(TOOLKIT_PATH, TOOLKIT).replace(NPX_SDK, "now-sdk");
  out = out.replace(/`docs\//g, "`${CLAUDE_PLUGIN_ROOT}/docs/");
  out = out.replace(
    "using its exact name as `subagent_type`.",
    `using \`${PREFIX}\` followed by its exact name as \`subagent_type\` (for example \`${PREFIX}assisted-delivery-research\`).`,
  );
  out = out
    .split("\n")
    .map((line) => {
      if (/^skills:/.test(line)) {
        return line.replace(/([:,]\s*)([\w-]+)(?=\s*(,|$))/g, (match, lead, name) => (skills.includes(name) ? `${lead}${PREFIX}${name}` : match));
      }
      if (/Agent`? tool/.test(line)) {
        return line.replace(/`([\w-]+)`/g, (match, name) => (agents.includes(name) ? `\`${PREFIX}${name}\`` : match));
      }
      return line;
    })
    .join("\n");
  // Plugin agents ignore permissionMode, so do not claim it in the packaged copy.
  out = out.replace(/^permissionMode:.*\r?\n/m, "");
  // Agents that use the SDK (directly or through its skill) get the run-it-installed rule.
  if (/^name:/m.test(out) && /now-sdk|servicenow-sdk:/.test(out)) out = `${out.replace(/\s*$/, "\n")}${SDK_NOTE}`;
  return out;
}

// What a rewrite must not leave behind; the build fails rather than ship any of these.
export function leftovers(text, file) {
  const problems = [];
  text.split("\n").forEach((line, index) => {
    const where = `${file}:${index + 1}`;
    if (TOOLKIT_PATH.test(line)) problems.push(`${where} still calls the toolkit at ~/.claude/assisted-delivery`);
    TOOLKIT_PATH.lastIndex = 0;
    if (/C:[\\/]+Users[\\/]/i.test(line)) problems.push(`${where} has a path on the owner's machine`);
    if (/\bnpx\s+(@servicenow\/sdk|now-sdk)\b/.test(line) && !line.includes("never as `npx")) problems.push(`${where} runs the SDK through npx`);
    if (/subagent_type/.test(line) && /`assisted-delivery-[\w-]+`/.test(line) && !line.includes(PREFIX)) {
      problems.push(`${where} names a specialist for the Agent tool without the ${PREFIX} prefix`);
    }
  });
  return problems;
}

function filesUnder(dir) {
  return readdirSync(dir, { recursive: true })
    .map((entry) => join(dir, String(entry)))
    .filter((path) => statSync(path).isFile())
    .sort();
}

export function hashFiles(dir) {
  const hash = createHash("sha256");
  for (const file of filesUnder(dir)) hash.update(relative(dir, file).replace(/\\/g, "/")).update(readFileSync(file));
  return hash.digest("hex").slice(0, 16);
}

const HOOKS = {
  hooks: {
    SessionStart: [{ hooks: [{ type: "command", command: 'node "${CLAUDE_PLUGIN_ROOT}/hooks/install-toolkit.mjs"', timeout: 600 }] }],
    // The guard blocks risky shell commands and approves agents' routine work, including file tools.
    PreToolUse: [{ matcher: "Bash|Write|Edit|NotebookEdit|Read|Glob|Grep", hooks: [{ type: "command", command: 'node "${CLAUDE_PLUGIN_ROOT}/hooks/guard.mjs"' }] }],
  },
};

const writeJson = (path, value) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
};

function zip(folder, zipPath) {
  rmSync(zipPath, { force: true });
  // Windows' own tar writes zip files; Git Bash's tar does not.
  const tar = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
  const result = spawnSync(tar, ["-a", "-c", "-f", zipPath, "-C", dirname(folder), relative(dirname(folder), folder)], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`zip failed: ${result.stderr}`);
}

export function build(repoRoot) {
  const manifest = JSON.parse(readFileSync(join(repoRoot, ".claude-plugin", "plugin.json"), "utf8"));
  const version = manifest.version;
  const dist = join(repoRoot, "dist");
  const folderName = `${PLUGIN_NAME}-${version}`;
  const market = join(dist, folderName);
  const plugin = join(market, "plugins", PLUGIN_NAME);
  rmSync(dist, { recursive: true, force: true });

  const agentFiles = readdirSync(join(repoRoot, "agents")).filter((file) => file.endsWith(".md")).sort();
  const agents = agentFiles.map((file) => file.replace(/\.md$/, ""));
  const skills = readdirSync(join(repoRoot, "skills")).filter((name) => existsSync(join(repoRoot, "skills", name, "SKILL.md"))).sort();
  const problems = [];
  const rewrite = (from, to, label) => {
    const text = rewriteMarkdown(readFileSync(from, "utf8"), { agents, skills });
    problems.push(...leftovers(text, label));
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, text);
  };

  for (const file of agentFiles) rewrite(join(repoRoot, "agents", file), join(plugin, "agents", file), `agents/${file}`);
  for (const name of skills) rewrite(join(repoRoot, "skills", name, "SKILL.md"), join(plugin, "skills", name, "SKILL.md"), `skills/${name}/SKILL.md`);
  for (const file of readdirSync(join(repoRoot, "docs")).filter((file) => file.endsWith(".md") && !OWNER_DOCS.has(file))) {
    const text = readFileSync(join(repoRoot, "docs", file), "utf8").replace(TOOLKIT_PATH, TOOLKIT);
    mkdirSync(join(plugin, "docs"), { recursive: true });
    writeFileSync(join(plugin, "docs", file), text);
  }

  const toolkitSource = join(repoRoot, "assisted-delivery");
  for (const entry of TOOLKIT_ENTRIES) cpSync(join(toolkitSource, entry), join(plugin, "toolkit", entry), { recursive: true, dereference: true });
  writeJson(join(plugin, "toolkit", ".packaged"), { version, hash: hashFiles(join(plugin, "toolkit")) });

  mkdirSync(join(plugin, "hooks"), { recursive: true });
  cpSync(join(toolkitSource, "hooks", "guard.mjs"), join(plugin, "hooks", "guard.mjs"));
  cpSync(join(repoRoot, "packaging", "install-toolkit.mjs"), join(plugin, "hooks", "install-toolkit.mjs"));
  writeJson(join(plugin, "hooks", "hooks.json"), HOOKS);

  writeJson(join(plugin, ".claude-plugin", "plugin.json"), { name: PLUGIN_NAME, version, description: manifest.description });
  const entry = { name: PLUGIN_NAME, source: `./plugins/${PLUGIN_NAME}`, description: manifest.description, version };
  const description = "ServiceNow Assisted Delivery agents for Claude Code";
  writeJson(join(market, ".claude-plugin", "marketplace.json"), { name: MARKETPLACE_NAME, owner: { name: "ServiceNow Assisted Delivery" }, metadata: { description }, plugins: [entry] });
  // The repo itself is the GitHub marketplace, pointing at the built plugin inside dist/.
  writeJson(join(repoRoot, ".claude-plugin", "marketplace.json"), {
    name: MARKETPLACE_NAME,
    owner: { name: "ServiceNow Assisted Delivery" },
    metadata: { description },
    plugins: [{ ...entry, source: `./dist/${folderName}/plugins/${PLUGIN_NAME}` }],
  });

  const readme = readFileSync(join(repoRoot, "packaging", "README.md"), "utf8").replaceAll("{{version}}", version).replaceAll("{{folder}}", folderName);
  writeFileSync(join(market, "README.md"), readme);
  writeFileSync(join(plugin, "README.md"), readme);

  // The full guide is sent alongside the zip, not inside it, so it is easy to find and read first.
  const guide = readFileSync(join(repoRoot, "packaging", "guide.html"), "utf8").replaceAll("{{version}}", version).replaceAll("{{folder}}", folderName);
  problems.push(...guideProblems(guide, agents));
  const guidePath = join(dist, `${folderName}-guide.html`);
  writeFileSync(guidePath, guide);

  if (problems.length > 0) throw new Error(`The package is not safe to ship:\n  ${problems.join("\n  ")}`);
  const zipPath = join(dist, `${folderName}.zip`);
  zip(market, zipPath);
  return { version, market, zipPath, guidePath, agents: agents.length, skills: skills.length };
}

// Every packaged agent is described in the guide, and the guide describes no agent that is not shipped.
export function guideProblems(html, agents) {
  const described = new Set([...html.matchAll(/data-agent="([\w-]+)"/g)].map((match) => match[1]));
  const problems = agents.filter((agent) => !described.has(agent)).map((agent) => `guide.html does not describe ${agent}`);
  for (const agent of described) if (!agents.includes(agent)) problems.push(`guide.html describes ${agent}, which is not in the package`);
  if (/\{\{\w+\}\}/.test(html)) problems.push("guide.html has an unfilled {{placeholder}}");
  return problems;
}

const isMain = process.argv[1] && resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(process.argv[1]).toLowerCase();
if (isMain) {
  try {
    const result = build(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
    process.stdout.write(`Built ${PLUGIN_NAME} ${result.version}: ${result.agents} agents, ${result.skills} skills\n  ${result.market}\n  ${result.zipPath}\n  ${result.guidePath}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
