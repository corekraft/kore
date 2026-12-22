import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { stringify } from "yaml";
import { afterEach, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  INSTALL_FILE,
  readSteps,
  taskMentioning,
} from "./vps-agent-runner-spike-firecracker-support.js";
import { readDefaults } from "./vps-agent-runner-spike-kata-support.js";

const DEFAULTS = "infra/hosts/vps/roles/agent-runner-spike/defaults/main.yaml";
const LEVER = "agent_runner_spike_lever_fc_dial";
const SOURCE = [
  "[hypervisor.firecracker]",
  'path = "/opt/kata/bin/firecracker"',
  "",
  "[agent.kata]",
  "dial_timeout_ms = 45000",
  "create_container_timeout = 30",
  "",
].join("\n");

const scratch: string[] = [];

afterEach(async () => {
  for (const dir of scratch.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

async function writeCopy(vars: Readonly<Record<string, unknown>>) {
  const dir = await fs.mkdtemp(join(tmpdir(), "fc-dial-"));
  scratch.push(dir);
  const copy = join(dir, "configuration-rs-fc.toml");
  const tasks = await readSteps(INSTALL_FILE);
  const task: Record<string, unknown> = {
    ...taskMentioning(
      tasks,
      "{{ agent_runner_spike_firecracker_config }}",
      "ansible.builtin.copy",
    ),
  };
  const args = { ...(task["ansible.builtin.copy"] as object) };
  Reflect.deleteProperty(args, "owner");
  Reflect.deleteProperty(args, "group");
  task["ansible.builtin.copy"] = args;
  const play = join(dir, "play.yaml");
  await fs.writeFile(
    play,
    stringify([
      {
        hosts: "localhost",
        gather_facts: false,
        vars_files: [join(await findRoot(), DEFAULTS)],
        tasks: [task],
      },
    ]),
  );
  const extra = JSON.stringify({
    agent_runner_spike_firecracker: true,
    agent_runner_spike_firecracker_config: copy,
    spike_firecracker_default: {
      content: Buffer.from(SOURCE).toString("base64"),
    },
    ...vars,
  });
  await promisify(execFile)("ansible-playbook", [
    "-i",
    "localhost,",
    "-c",
    "local",
    play,
    "-e",
    extra,
  ]);
  return fs.readFile(copy, "utf8");
}

function todays(prefix: string): string {
  return SOURCE.replace(
    "/opt/kata/bin/firecracker",
    `${prefix}/bin/firecracker`,
  ).replace(
    "dial_timeout_ms = 45000",
    "dial_timeout_ms = 45000\nreconnect_timeout_ms = 45000",
  );
}

const PREFIX = "/opt/firecracker/v1.19.0";

test("the Firecracker dial lever is off by default, and the copy keeps the dial timeout of 45000", async () => {
  assert.equal((await readDefaults())[LEVER], false);
  assert.equal(await writeCopy({}), todays(PREFIX));
});

test("the Firecracker dial lever sets dial_timeout_ms to 10 and changes nothing else", async () => {
  assert.equal(
    await writeCopy({ [LEVER]: true }),
    todays(PREFIX).replace("dial_timeout_ms = 45000", "dial_timeout_ms = 10"),
  );
});
