import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}
const readHost = (path: string) => readRoot(`infra/hosts/vps/${path}`);

function size(text: string, key: string): number {
  const value = new RegExp(`^${key}: (\\d+)(?:GiB|g)$`, "m").exec(text)?.[1];
  assert.ok(value, key);
  return Number(value);
}

test("the judge role runs after incus, only while judge-host is on", async () => {
  assert.match(
    await readHost("site.yaml"),
    /^ {4}- incus\n {4}- role: judge\n {6}when: kore_judge_host_flag \| bool$/m,
  );
});

test("the judge VM has 2 CPUs, 4 GiB of memory, 40 GiB of disk and only the judge bridge", async () => {
  const defaults = await readHost("roles/judge/defaults/main.yaml");
  assert.match(defaults, /^judge_cpus: 2$/m);
  assert.match(defaults, /^judge_memory: 4GiB$/m);
  assert.match(defaults, /^judge_disk: 40GiB$/m);
  assert.match(defaults, /^judge_bridge: incusbr-judge$/m);
  const template = await readHost(
    "roles/judge/templates/judge-instance.yaml.j2",
  );
  assert.match(
    template,
    /eth0:\n {4}name: eth0\n {4}network: \{\{ judge_bridge \}\}/,
  );
  assert.equal(template.match(/type: nic/g)?.length, 1);
  assert.doesNotMatch(template, /incus_bridge/);
});

test("the judge VM gets no SSH server, no SSH key and no tailnet, and no task deletes it", async () => {
  const template = await readHost(
    "roles/judge/templates/judge-instance.yaml.j2",
  );
  const tasks = await readHost("roles/judge/tasks/main.yaml");
  assert.match(template, /users: \[\]/);
  assert.doesNotMatch(template, /openssh|ssh_authorized_keys|sudo|tailscale/);
  assert.doesNotMatch(tasks, /openssh|tailscale|delete/);
});

test("a rerun starts the judge VM when it is stopped, before it waits for the agent", async () => {
  const tasks = await readHost("roles/judge/tasks/main.yaml");
  assert.match(
    tasks,
    /ansible\.builtin\.command: incus start \{\{ judge_name \}\}\n {2}when: judge_state\.stdout != "RUNNING"/,
  );
  assert.ok(tasks.indexOf("incus start") < tasks.indexOf("Wait for the agent"));
});

function applyPrefixes(allowlist: string): string[] {
  const block = /APPLY_PREFIXES[^=]*= \[([\s\S]*?)\];/.exec(allowlist)?.[1];
  assert.ok(
    block,
    "APPLY_PREFIXES in tools/harness/src/host-update/allowlist.ts",
  );
  return [...block.matchAll(/"([^"]+)"/g)].map((match) => match[1] ?? "");
}

test("the root apply of the host updater holds no file of the judge role", async () => {
  const root = await findRoot();
  const allowlist = await readRoot(
    "tools/harness/src/host-update/allowlist.ts",
  );
  const judgeDir = "infra/hosts/vps/roles/judge";
  const judgePaths = (
    await readdir(join(root, judgeDir), { recursive: true })
  ).map((path) => `${judgeDir}/${path}`);
  const covering = applyPrefixes(allowlist).filter((prefix) =>
    judgePaths.some((path) => path.startsWith(prefix)),
  );
  assert.deepEqual(covering, []);
});

test("the declared node holds the memory of the cluster and both VMs, and the thin pool holds both VM disks", async () => {
  const incus = await readHost("roles/incus/defaults/main.yaml");
  const judge = await readHost("roles/judge/defaults/main.yaml");
  const { environment } = await loadRepository("vps");
  const clusterMemoryMB = environment.cluster?.memoryMB;
  assert.ok(
    clusterMemoryMB,
    "Declare environment.cluster.memoryMB in infra/environments/vps/environment.yaml; the memory check counts it.",
  );
  assert.ok(
    clusterMemoryMB / 1024 +
      size(incus, "incus_agents_memory") +
      size(judge, "judge_memory") <=
      size(incus, "incus_node_memory"),
  );
  assert.ok(
    size(incus, "incus_agents_disk") + size(judge, "judge_disk") <=
      size(incus, "incus_thinpool_size"),
  );
});
