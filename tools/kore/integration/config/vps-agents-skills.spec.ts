import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

function taskBlock(tasks: string, name: string): string {
  const block = tasks.split(`- name: ${name}\n`)[1]?.split("\n- name:")[0];
  assert.ok(block, name);
  return block;
}

const defaultsPath = "infra/hosts/vps/roles/agents/defaults/main.yaml";
const tasksPath = "infra/hosts/vps/roles/agents/tasks/main.yaml";
const installName = "Install the pinned agent skills";

const mattpocockSkills = [
  "wayfinder",
  "research",
  "prototype",
  "grilling",
  "domain-modeling",
  "writing-for-agents",
  "grill-with-docs",
  "to-spec",
  "to-tickets",
  "implement-spec",
  "tdd",
  "code-review",
];

test("the agents role pins the skills CLI to an exact version and each skill source to a full commit, never latest", async () => {
  const defaults = await readRoot(defaultsPath);
  assert.match(defaults, /^agents_skills_cli_version: "1\.11\.0"$/m);
  assert.match(
    defaults,
    /^ {4}commit: "4cf254eb8ad1036500595515332f8b3030c25cce"$/m,
  );
  assert.match(
    defaults,
    /^ {4}commit: "c5026c9e262e62bf8c500a46a195a92b2469765f"$/m,
  );
  assert.doesNotMatch(defaults, /\blatest\b/);
});

test("the role lists the 13 agent skills once each, twelve from mattpocock/skills and asd-ste100 from danyuchn/asd-ste100-skill", async () => {
  const defaults = await readRoot(defaultsPath);
  const sources = defaults.split("agents_skill_sources:\n")[1] ?? "";
  const [mattpocock = "", asd = ""] = sources
    .split(/^ {2}- source: /m)
    .slice(1);
  assert.match(mattpocock, /^mattpocock\/skills\n/);
  assert.match(asd, /^danyuchn\/asd-ste100-skill\n/);
  const listed = [
    ...(mattpocock.split("skills:\n")[1]?.matchAll(/^ {6}- (\S+)$/gm) ?? []),
    ...(asd.split("skills:\n")[1]?.matchAll(/^ {6}- (\S+)$/gm) ?? []),
  ].map((match) => match[1]);
  assert.deepEqual(listed, [...mattpocockSkills, "asd-ste100"]);
});

test("the install runs the pinned CLI for each skill from its source at its pinned commit, globally, for Claude Code, without prompts, as the agent", async () => {
  const tasks = await readRoot(tasksPath);
  const block = taskBlock(tasks, installName);
  assert.match(
    block,
    /npx --yes skills@\{\{ agents_skills_cli_version \}\} add "\$SOURCE#\$COMMIT" --skill="\$SKILL" -g -a claude-code -y/,
  );
  assert.match(block, /^ {2}become: true$/m);
  assert.match(block, /^ {2}become_user: "\{\{ agents_user \}\}"$/m);
  assert.match(block, /SOURCE: "\{\{ item\.0\.source \}\}"/);
  assert.match(block, /COMMIT: "\{\{ item\.0\.commit \}\}"/);
  assert.match(block, /SKILL: "\{\{ item\.1 \}\}"/);
  assert.match(
    block,
    /loop: "\{\{ agents_skill_sources \| subelements\('skills'\) \}\}"/,
  );
  assert.doesNotMatch(block, /latest/);
});

test("the install reports a change only when it installed a skill, and skips a skill whose lock records the pinned commit and whose SKILL.md exists", async () => {
  const tasks = await readRoot(tasksPath);
  const block = taskBlock(tasks, installName);
  assert.match(block, /jq -r --arg name "\$SKILL"/);
  assert.match(block, /\$HOME\/\.claude\/skills\/\$SKILL\/SKILL\.md/);
  assert.match(block, /echo unchanged/);
  assert.match(block, /echo installed/);
  assert.match(
    block,
    /changed_when: "'installed' in agents_skills_install\.stdout"/,
  );
});

test("the install runs after the agent's tools, so npx is on disk, and is skipped in check mode", async () => {
  const tasks = await readRoot(tasksPath);
  const tools = tasks.indexOf("- name: Install the agent's tools\n");
  const claude = tasks.indexOf(
    "- name: Create the agent's Claude Code directory\n",
  );
  const install = tasks.indexOf(`- name: ${installName}\n`);
  assert.ok(tools >= 0 && claude > tools, "the agent's tools come first");
  assert.ok(
    install > claude,
    "the skills install after the Claude Code directory",
  );
  assert.match(taskBlock(tasks, installName), /not ansible_check_mode/);
});

function hostBlock(inventory: string, host: string): string {
  const lines = inventory.split("\n");
  const start = lines.findIndex((line) => line === `    ${host}:`);
  assert.ok(start >= 0, host);
  const next = lines.findIndex(
    (line, index) => index > start && /^ {4}\S/.test(line),
  );
  return lines.slice(start, next < 0 ? undefined : next).join("\n");
}

test("the skills install is off by default and turned on only for kore-agent-runner, so kore-agents does not install them", async () => {
  const defaults = await readRoot(defaultsPath);
  const inventory = await readRoot("infra/hosts/vps/inventory.yaml");
  assert.match(defaults, /^agents_skills_enabled: false$/m);
  assert.match(
    hostBlock(inventory, "kore-agent-runner"),
    /^ {6}agents_skills_enabled: true$/m,
  );
  for (const host of ["kore-vps", "kore-epyc", "kore-prod", "kore-nonprod"]) {
    assert.doesNotMatch(hostBlock(inventory, host), /agents_skills_enabled/);
  }
});

test("the install runs only when agents_skills_enabled is set, and never in check mode", async () => {
  const tasks = await readRoot(tasksPath);
  assert.match(
    taskBlock(tasks, installName),
    /^ {2}when: agents_skills_enabled \| bool and not ansible_check_mode$/m,
  );
});

test("the guard is not a registered name, so the install's register keeps agents_skills_install and the guard stays a plain variable", async () => {
  const tasks = await readRoot(tasksPath);
  assert.doesNotMatch(tasks, /register: agents_skills_enabled\b/);
  assert.match(
    taskBlock(tasks, installName),
    /register: agents_skills_install$/m,
  );
});
