import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { guideProblems, leftovers, rewriteMarkdown } from "./build-plugin.mjs";
import { copyToolkit, isCurrent, toolkitPaths } from "./install-toolkit.mjs";

const names = { agents: ["assisted-delivery-research", "assisted-delivery-supervisor"], skills: ["application-audit"] };

test("toolkit calls move to the plugin data folder; the project registry stays in the home folder", () => {
  const text = rewriteMarkdown(
    '"$HOME/.claude/assisted-delivery/node_modules/.bin/tsx.cmd" "~/.claude/assisted-delivery/src/x.ts"\nRegistry: ~/.claude/assisted-delivery-programs.json\n',
    names,
  );
  assert.match(text, /"\$\{CLAUDE_PLUGIN_DATA\}\/toolkit\/node_modules\/\.bin\/tsx\.cmd" "\$\{CLAUDE_PLUGIN_DATA\}\/toolkit\/src\/x\.ts"/);
  assert.match(text, /~\/\.claude\/assisted-delivery-programs\.json/);
  assert.deepEqual(leftovers(text, "a.md"), []);
});

test("specialists named for the Agent tool and local skills get the plugin prefix; other names do not", () => {
  const text = rewriteMarkdown(
    [
      "---",
      "skills: application-audit, servicenow-sdk:now-sdk",
      "permissionMode: bypassPermissions",
      "---",
      "tool, using its exact name as `subagent_type`.",
      "Delegate to `assisted-delivery-research` via the `Agent` tool.",
      "The `assisted-delivery-research` report is current-state only.",
    ].join("\n"),
    names,
  );
  assert.match(text, /skills: servicenow-assisted-delivery:application-audit, servicenow-sdk:now-sdk/);
  assert.doesNotMatch(text, /permissionMode/);
  assert.match(text, /using `servicenow-assisted-delivery:` followed by its exact name as `subagent_type`/);
  assert.match(text, /`servicenow-assisted-delivery:assisted-delivery-research` via the `Agent` tool/);
  assert.match(text, /The `assisted-delivery-research` report/);
});

test("the build refuses to ship owner paths, unconverted toolkit calls, or bare specialist names", () => {
  const problems = leftovers(
    ['"$HOME/.claude/assisted-delivery/src/x.ts"', "C:\\Users\\someone\\file", "set subagent_type to `assisted-delivery-research`", "npx @servicenow/sdk query"].join("\n"),
    "a.md",
  );
  assert.equal(problems.length, 4);
});

test("SDK calls use the installed now-sdk, and agents that use the SDK are told so", () => {
  const agent = rewriteMarkdown("---\nname: x\nskills: servicenow-sdk:now-sdk\n---\nRun `npx @servicenow/sdk query sys_app` or `npx now-sdk explain`.\n", names);
  assert.match(agent, /Run `now-sdk query sys_app` or `now-sdk explain`\./);
  assert.match(agent, /## Running the ServiceNow SDK/);
  assert.deepEqual(leftovers(agent, "x.md"), []);
  assert.doesNotMatch(rewriteMarkdown("---\nname: y\n---\nWorks from documents only.\n", names), /Running the ServiceNow SDK/);
});

test("the toolkit installs once and again only when the packaged toolkit changes", () => {
  const root = mkdtempSync(join(tmpdir(), "plugin-root-"));
  const data = mkdtempSync(join(tmpdir(), "plugin-data-"));
  const paths = toolkitPaths(root, data);
  mkdirSync(join(paths.source, "src"), { recursive: true });
  writeFileSync(join(paths.source, "src", "a.ts"), "export {};");
  writeFileSync(join(paths.source, "package-lock.json"), "{}");
  writeFileSync(paths.stamp, "v1");
  assert.equal(isCurrent(paths), false);
  assert.equal(copyToolkit(paths), true, "no dependencies installed yet");
  mkdirSync(join(paths.target, "node_modules", ".bin"), { recursive: true });
  writeFileSync(paths.tsx, "");
  writeFileSync(paths.installed, readFileSync(paths.stamp, "utf8"));
  assert.equal(isCurrent(paths), true);

  // A new build with the same dependencies: files are replaced, npm is not rerun, removed files go away.
  writeFileSync(paths.stamp, "v2");
  writeFileSync(join(paths.source, "src", "b.ts"), "export {};");
  writeFileSync(join(paths.target, "src", "stale.ts"), "");
  assert.equal(isCurrent(paths), false);
  assert.equal(copyToolkit(paths), false);
  assert.equal(existsSync(join(paths.target, "src", "b.ts")), true);
  assert.equal(existsSync(join(paths.target, "src", "stale.ts")), false);

  // Changed dependencies reinstall.
  writeFileSync(join(paths.source, "package-lock.json"), '{"changed":true}');
  assert.equal(copyToolkit(paths), true);
});

test("the guide must describe exactly the packaged agents, with every placeholder filled", () => {
  const agents = ["assisted-delivery-research", "assisted-delivery-backlog"];
  assert.deepEqual(guideProblems('<div data-agent="assisted-delivery-research"></div><div data-agent="assisted-delivery-backlog"></div>', agents), []);
  const problems = guideProblems('<div data-agent="assisted-delivery-research"></div><div data-agent="assisted-delivery-level-of-effort"></div> {{version}}', agents);
  assert.equal(problems.length, 3);
});
