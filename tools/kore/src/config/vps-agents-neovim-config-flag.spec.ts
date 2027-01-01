import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "./index.js";

const flagName = "agent-runner-neovim-config";
const flagVariable = "agents_neovim_config_flag";
const roleDir = "infra/hosts/vps/roles/agents";

type Task = {
  name: string;
  when?: unknown;
  tags?: string[];
  become_user?: string;
  "ansible.builtin.import_tasks"?: string;
  "ansible.builtin.git"?: { dest?: string; version?: string };
  "ansible.builtin.template"?: { dest?: string };
};
type Play = { hosts: string; vars?: Record<string, unknown> };

async function readText(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function readParsed(path: string): Promise<unknown> {
  return parse(await readText(path));
}

async function roleTasks(file: string): Promise<Task[]> {
  return (await readParsed(`${roleDir}/tasks/${file}`)) as Task[];
}

function indexOfTask(tasks: Task[], name: string): number {
  const index = tasks.findIndex((task) => task.name === name);
  assert.ok(index >= 0, `the role has no task named "${name}"`);
  return index;
}

test("the flag is declared in the catalog for prod alone", async () => {
  assert.match(
    await readText("infra/catalog/flags.yaml"),
    new RegExp(
      `"name": "${flagName}",\\s+"kind": "feature",\\s+"applies": \\["prod"\\]`,
    ),
  );
});

test("the flag stays off in the prod overlay and in the role default", async () => {
  const overlay = (await readParsed(
    "infra/environments/prod/environment.yaml",
  )) as { features: Record<string, unknown> };
  const defaults = (await readParsed(
    `${roleDir}/defaults/main.yaml`,
  )) as Record<string, unknown>;
  assert.equal(overlay.features[flagName], false);
  assert.equal(defaults[flagVariable], false);
});

test("the kore-agent-runner play reads the flag from the prod overlay, with default false", async () => {
  const plays = (await readParsed("infra/hosts/vps/epyc.yaml")) as Play[];
  const read = plays.find((play) => play.hosts === "kore-agent-runner")?.vars?.[
    flagVariable
  ];
  assert.ok(typeof read === "string", "the play sets no flag read");
  assert.match(read, /environments\/prod\/environment\.yaml/);
  assert.match(
    read,
    new RegExp(`features\\['${flagName}'\\] \\| default\\(false\\)`),
  );
});

test("the role imports the Neovim tasks only while the flag is on, after the agent's tools", async () => {
  const tasks = await roleTasks("main.yaml");
  const index = indexOfTask(tasks, "Set up the Neovim config of the agent");
  assert.ok(index > indexOfTask(tasks, "Install the agent's tools"));
  assert.equal(
    tasks[index]?.["ansible.builtin.import_tasks"],
    "neovim-config.yaml",
  );
  assert.equal(tasks[index]?.when, `${flagVariable} | bool`);
  assert.deepEqual(tasks[index]?.tags, ["neovim-config"]);
});

test("the extra tools go into a mise conf.d file, beside the managed config.toml", async () => {
  const tasks = await roleTasks("neovim-config.yaml");
  const write = tasks[indexOfTask(tasks, "Pin the tools of the Neovim config")];
  assert.equal(
    write?.["ansible.builtin.template"]?.dest,
    "/home/{{ agents_user }}/.config/mise/conf.d/nvim.toml",
  );
});

test("each extra tool is pinned to an exact version", async () => {
  const defaults = (await readParsed(`${roleDir}/defaults/main.yaml`)) as {
    agents_neovim_tools: Record<string, string>;
  };
  for (const [name, version] of Object.entries(defaults.agents_neovim_tools)) {
    assert.match(version, /^(temurin-)?\d+\.\d+\.\d+(\+[\w.]+)?$/, name);
  }
});

test("the Neovim tools bring the Java that ktfmt runs on", async () => {
  const defaults = (await readParsed(`${roleDir}/defaults/main.yaml`)) as {
    agents_neovim_tools: Record<string, string>;
  };
  assert.equal(defaults.agents_neovim_tools.java, "temurin-25.0.2+10.0.LTS");
});

test("the config is cloned at a pinned commit, and lazy.nvim at the commit of its lockfile", async () => {
  const defaults = (await readParsed(`${roleDir}/defaults/main.yaml`)) as {
    agents_neovim_config_commit: string;
  };
  assert.match(defaults.agents_neovim_config_commit, /^[0-9a-f]{40}$/);
  const tasks = await roleTasks("neovim-config.yaml");
  const config = tasks[indexOfTask(tasks, "Clone the pinned Neovim config")];
  const lazy = tasks[indexOfTask(tasks, "Clone the locked lazy.nvim")];
  assert.equal(
    config?.["ansible.builtin.git"]?.version,
    "{{ agents_neovim_config_commit }}",
  );
  assert.match(
    String(lazy?.["ansible.builtin.git"]?.version),
    /\['lazy\.nvim'\]\.commit/,
  );
});

test("the role proves that nvim-tree and each parser load", async () => {
  const text = await readText(`${roleDir}/tasks/neovim-config.yaml`);
  assert.match(text, /require\('nvim-tree'\)/);
  assert.match(text, /vim\.treesitter\.language\.add/);
  assert.match(text, /vim\.cmd\('cquit'\)/);
});
