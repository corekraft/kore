import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
const FLAG = "agent_runner_spike_max_pods";
const REMOVE = `${FLAG}_remove`;
const RESTART = "Restart k3s of the agent runner spike";
const scratch: string[] = [];

afterEach(async () => {
  for (const dir of scratch.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

interface Options {
  readonly check?: boolean;
}

interface Host {
  readonly k3sInstalled?: boolean;
}

async function host({ k3sInstalled = true }: Host = {}) {
  const dir = await fs.mkdtemp(join(tmpdir(), "max-pods-"));
  scratch.push(dir);
  const role = join(dir, "roles/agent-runner-spike");
  const bin = join(dir, "bin");
  const binary = join(bin, k3sInstalled ? "k3s" : "absent");
  await fs.cp(join(await findRoot(), ROLE), role, { recursive: true });
  for (const name of await fs.readdir(join(role, "tasks"))) {
    const file = join(role, "tasks", name);
    const text = await fs.readFile(file, "utf8");
    await fs.writeFile(
      file,
      text
        .replace(/^ *(owner|group): root\n/gm, "")
        .replaceAll("/usr/local/bin/k3s", binary),
    );
  }
  const restarts = join(dir, "restarts");
  const config = join(dir, "config.yaml.d");
  const capacity = join(dir, "capacity");
  const broken = join(dir, "restart-fails");
  await fs.writeFile(capacity, "110");
  await fs.mkdir(bin);
  const answer = k3sInstalled ? `cat ${capacity}` : "exit 127";
  await fs.writeFile(join(bin, "k3s"), `#!/bin/sh\n${answer}\n`, {
    mode: 0o755,
  });
  await fs.writeFile(
    join(dir, "restart.sh"),
    [
      `[ -e ${broken} ] && exit 1`,
      `echo restart >> ${restarts}`,
      `limit=$(cat ${config}/*.yaml 2>/dev/null | sed -n 's/.*max-pods=//p')`,
      `printf '%s' "\${limit:-110}" > ${capacity}`,
      "",
    ].join("\n"),
  );
  await fs.writeFile(
    join(role, "handlers/main.yaml"),
    `- name: ${RESTART}\n  ansible.builtin.command: sh ${join(dir, "restart.sh")}\n`,
  );
  const play = join(dir, "play.yaml");
  await fs.writeFile(
    play,
    "- hosts: localhost\n  gather_facts: false\n  roles: [agent-runner-spike]\n",
  );

  async function run(
    vars: Readonly<Record<string, unknown>> = {},
    options: Options = {},
  ) {
    const extra = JSON.stringify({
      agent_runner_spike_max_pods_dir: config,
      ...vars,
    });
    const args = ["-i", "localhost,", "-c", "local", play, "-e", extra];
    const env = {
      ...process.env,
      ANSIBLE_ROLES_PATH: join(dir, "roles"),
      PATH: `${bin}:${process.env["PATH"] ?? ""}`,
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

  async function dropIns(): Promise<Record<string, unknown>> {
    const names = await fs.readdir(config).catch(() => []);
    const entries = await Promise.all(
      names.map(async (name) => [
        name,
        parse(await fs.readFile(join(config, name), "utf8")) as unknown,
      ]),
    );
    return Object.fromEntries(entries) as Record<string, unknown>;
  }

  async function restartCount(): Promise<number> {
    const text = await fs.readFile(restarts, "utf8").catch(() => "");
    return text.split("\n").filter(Boolean).length;
  }

  async function podLimit(): Promise<string> {
    return fs.readFile(capacity, "utf8");
  }

  async function breakRestart(fails: boolean): Promise<void> {
    await (fails ? fs.writeFile(broken, "") : fs.rm(broken));
  }

  return { run, dropIns, restartCount, podLimit, breakRestart };
}

test("a role run with the defaults writes no kubelet argument and does not restart k3s", async () => {
  const node = await host();
  const result = await node.run();
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);
});

test("the flag gives the kubelet room for 250 pods and restarts k3s only when the value changes", async () => {
  const node = await host();
  const first = await node.run({ [FLAG]: true });
  assert.equal(first.code, 0, first.output);
  assert.deepEqual(await node.dropIns(), {
    "90-kore-max-pods.yaml": { "kubelet-arg+": ["max-pods=250"] },
  });
  assert.equal(await node.restartCount(), 1);

  const again = await node.run({ [FLAG]: true });
  assert.equal(again.code, 0, again.output);
  assert.equal(await node.restartCount(), 1);
});

test("check mode reports the change and writes and restarts nothing", async () => {
  const node = await host();
  const result = await node.run({ [FLAG]: true }, { check: true });
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /max-pods=250/);
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);
});

test("the undo removes the kubelet argument and restarts k3s only when it was there", async () => {
  const node = await host();
  await node.run({ [FLAG]: true });

  const undo = await node.run({ [REMOVE]: true });
  assert.equal(undo.code, 0, undo.output);
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 2);

  const again = await node.run({ [REMOVE]: true });
  assert.equal(again.code, 0, again.output);
  assert.equal(await node.restartCount(), 2);
});

test("a run with the option and its undo both on is refused before any change", async () => {
  const node = await host();
  const result = await node.run({ [FLAG]: true, [REMOVE]: true });
  assert.notEqual(result.code, 0);
  assert.match(result.output, new RegExp(`Set ${FLAG} to false to remove`));
  assert.match(result.output, new RegExp(`set ${REMOVE} to false to set`));
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);
});

test("a count that the pod network of the node cannot hold is refused before any change", async () => {
  const node = await host();
  for (const count of [251, 0, "many"]) {
    const result = await node.run({
      [FLAG]: true,
      agent_runner_spike_max_pods_count: count,
    });
    assert.notEqual(result.code, 0, `${count} must be refused`);
    assert.match(
      result.output,
      /Set agent_runner_spike_max_pods_count to a whole number from 1 to 250/,
    );
  }
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);
});

test("a rerun restarts k3s when the restart of the first run failed", async () => {
  const node = await host();
  await node.breakRestart(true);
  const failed = await node.run({ [FLAG]: true });
  assert.notEqual(failed.code, 0);
  assert.equal(await node.podLimit(), "110");

  await node.breakRestart(false);
  const again = await node.run({ [FLAG]: true });
  assert.equal(again.code, 0, again.output);
  assert.equal(await node.podLimit(), "250");
});

test("a rerun of the undo restarts k3s when the restart of the first undo failed", async () => {
  const node = await host();
  await node.run({ [FLAG]: true });
  await node.breakRestart(true);
  const failed = await node.run({ [REMOVE]: true });
  assert.notEqual(failed.code, 0);
  assert.equal(await node.podLimit(), "250");

  await node.breakRestart(false);
  const again = await node.run({ [REMOVE]: true });
  assert.equal(again.code, 0, again.output);
  assert.equal(await node.podLimit(), "110");
});

test("the undo on a host without k3s removes the kubelet argument and restarts nothing", async () => {
  const node = await host({ k3sInstalled: false });
  const result = await node.run({ [REMOVE]: true });
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);
});

test("the option on a host without k3s is refused before any change and names the flag that installs k3s", async () => {
  const node = await host({ k3sInstalled: false });
  const result = await node.run({ [FLAG]: true });
  assert.notEqual(result.code, 0);
  assert.match(result.output, /Add -e agent_runner_spike_k3s=true/);
  assert.deepEqual(await node.dropIns(), {});
  assert.equal(await node.restartCount(), 0);

  const preview = await node.run({ [FLAG]: true }, { check: true });
  assert.equal(preview.code, 0, preview.output);
});
