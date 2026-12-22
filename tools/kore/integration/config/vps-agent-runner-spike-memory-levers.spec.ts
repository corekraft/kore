import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { readDefaults } from "./vps-agent-runner-spike-kata-support.js";
import {
  INSTALL_FILE,
  readSteps,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
const RECLAIM = "agent_runner_spike_lever_reclaim_memory";
const CONFIG = [
  "[hypervisor.dragonball]",
  "reclaim_guest_freed_memory = false",
  "reconnect_timeout_ms = 3000",
  "",
].join("\n");
const scratch: string[] = [];

afterEach(async () => {
  for (const dir of scratch.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

interface Options {
  readonly vars?: Readonly<Record<string, unknown>>;
  readonly check?: boolean;
}

async function fixture() {
  const dir = await fs.mkdtemp(join(tmpdir(), "memory-levers-"));
  scratch.push(dir);
  const role = join(dir, "roles/agent-runner-spike");
  await fs.cp(join(await findRoot(), ROLE), role, { recursive: true });
  for (const name of await fs.readdir(join(role, "tasks"))) {
    const file = join(role, "tasks", name);
    const text = await fs.readFile(file, "utf8");
    await fs.writeFile(file, text.replace(/^ *(owner|group): root\n/gm, ""));
  }
  const paths = {
    source: join(dir, "default.toml"),
    copy: join(dir, "config/configuration-dragonball.toml"),
  };
  await fs.mkdir(join(dir, "config"));
  await fs.writeFile(paths.source, CONFIG);
  await fs.writeFile(paths.copy, CONFIG);
  const hostVars = {
    agent_runner_spike_dragonball: true,
    agent_runner_spike_kata_config_dir: join(dir, "config"),
    spike_config_source: paths.source,
    spike_config_copy: paths.copy,
    spike_config_levers: true,
  };
  return { dir, paths, hostVars };
}

function playOf(tasks: string | undefined): string {
  const body =
    tasks === undefined
      ? "  roles: [agent-runner-spike]\n"
      : `  tasks:\n    - ansible.builtin.include_role:\n        name: agent-runner-spike\n        tasks_from: ${tasks}\n`;
  return `- hosts: localhost\n  gather_facts: false\n${body}`;
}

async function host() {
  const { dir, paths, hostVars } = await fixture();

  async function run(tasks: string | undefined, options: Options = {}) {
    const play = join(dir, "play.yaml");
    await fs.writeFile(play, playOf(tasks));
    const vars = JSON.stringify({ ...hostVars, ...options.vars });
    const args = ["-i", "localhost,", "-c", "local", play, "-e", vars];
    const env = {
      ...process.env,
      ANSIBLE_ROLES_PATH: join(dir, "roles"),
    };
    return promisify(execFile)(
      "ansible-playbook",
      options.check ? [...args, "--check", "--diff"] : args,
      { env },
    ).then(
      ({ stdout }) => ({ code: 0, output: stdout }),
      (error: { code: number; stdout: string }) => ({
        code: error.code,
        output: error.stdout,
      }),
    );
  }

  return { ...paths, run };
}

test("the reclaim lever is off by default", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults[RECLAIM], false);
});

test("with the lever unset, the copy is byte for byte the copy without levers, and the lever check is skipped", async () => {
  const node = await host();
  const run = await node.run("kata-config-copy");
  assert.equal(run.code, 0, run.output);
  const copy = await fs.readFile(node.copy, "utf8");
  assert.equal(copy, CONFIG.replace("3000", "30000"));
  assert.match(run.output, /for a lever that is on\] \*+\nskipping:/);
});

test("the reclaim lever turns on reclaim_guest_freed_memory alone", async () => {
  const node = await host();
  const run = await node.run("kata-config-copy", { vars: { [RECLAIM]: true } });
  assert.equal(run.code, 0, run.output);
  assert.equal(
    await fs.readFile(node.copy, "utf8"),
    CONFIG.replace("3000", "30000").replace(
      "reclaim_guest_freed_memory = false",
      "reclaim_guest_freed_memory = true",
    ),
  );
});

test("a configuration of another runtime takes no lever", async () => {
  const node = await host();
  const vars = { [RECLAIM]: true, spike_config_levers: false };
  await node.run("kata-config-copy", { vars });
  const copy = await fs.readFile(node.copy, "utf8");
  assert.equal(copy, CONFIG.replace("3000", "30000"));
});

test("check mode of the reclaim lever reports the change and writes nothing", async () => {
  const node = await host();
  const vars = { [RECLAIM]: true };
  const run = await node.run("kata-config-copy", { vars, check: true });
  assert.equal(run.code, 0, run.output);
  assert.match(run.output, /\+reclaim_guest_freed_memory = true/);
  assert.equal(await fs.readFile(node.copy, "utf8"), CONFIG);
});

test("a default configuration with no reclaim line stops the run with the file and the next step", async () => {
  const node = await host();
  await fs.writeFile(node.source, "reconnect_timeout_ms = 3000\n");
  const vars = { [RECLAIM]: true };
  const run = await node.run("kata-config-copy", { vars });
  assert.notEqual(run.code, 0);
  assert.match(
    run.output,
    /no line reclaim_guest_freed_memory.*run the role again/s,
  );
});

test("only the Dragonball runtime passes the levers to its configuration copy", async () => {
  const steps = await readSteps(INSTALL_FILE);
  const include = steps.find(
    (step) => step["ansible.builtin.include_tasks"] === "kata-config-copy.yaml",
  );
  assert.equal(
    include?.vars?.["spike_config_levers"],
    "{{ spike_runtime.classes[0].handler == 'kata-dragonball' }}",
  );
});

test("a lever without the Dragonball flag is refused with the flag to add, before the run changes the host", async () => {
  const node = await host();
  const snapshots = join(dirname(node.source), "snapshots");
  const vars = {
    [RECLAIM]: true,
    agent_runner_spike_dragonball: false,
    agent_runner_spike_snapshot: true,
    agent_runner_spike_snapshot_dir: snapshots,
  };
  const run = await node.run(undefined, { vars });
  assert.notEqual(run.code, 0);
  assert.match(run.output, /-e agent_runner_spike_dragonball=true/);
  await assert.rejects(fs.access(snapshots), run.output);
});
