import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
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
const TEMPLATE = "agent_runner_spike_lever_template";
const SIZES = `${TEMPLATE}_sizes`;
const CONFIG = [
  "[hypervisor.dragonball]",
  "reclaim_guest_freed_memory = false",
  "reconnect_timeout_ms = 3000",
  "[hypervisor.dragonball.factory]",
  "enable_template = false",
  'template_path = "/run/vc/vm/template"',
  "",
].join("\n");
const KATA_CTL = `#!/bin/sh
echo "kata-ctl $*" >> "$FAKE_LOG"
[ -z "$FAKE_INIT_FAILS" ] || { echo "Error: new template vm" >&2; exit 1; }
memory=\${*##*--memory-mib }
mkdir -p "$FAKE_POOL/vm-$memory" && : > "$FAKE_POOL/vm-$memory/state"
`;

const scratch: string[] = [];

afterEach(async () => {
  for (const dir of scratch.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

interface Options {
  readonly vars?: Readonly<Record<string, unknown>>;
  readonly env?: Readonly<Record<string, string>>;
  readonly check?: boolean;
}

async function packTools(dir: string) {
  await fs.mkdir(join(dir, "pack/opt/kata/bin"), { recursive: true });
  await fs.writeFile(join(dir, "pack/opt/kata/bin/kata-ctl"), KATA_CTL, {
    mode: 0o755,
  });
  const tarball = join(dir, "tools.tar.zst");
  const member = "./opt/kata/bin/kata-ctl";
  const pack = ["--zstd", "-cf", tarball, "-C", join(dir, "pack"), member];
  await promisify(execFile)("tar", pack);
  const sha256 = createHash("sha256").update(await fs.readFile(tarball));
  return { url: `file://${tarball}`, sha256: sha256.digest("hex") };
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
    log: join(dir, "calls.log"),
    pool: join(dir, "pool"),
    kataCtl: join(dir, "kata/bin/kata-ctl"),
    source: join(dir, "default.toml"),
    copy: join(dir, "config/configuration-dragonball.toml"),
  };
  for (const folder of ["bin", "cache", "config", "kata/bin"]) {
    await fs.mkdir(join(dir, folder), { recursive: true });
  }
  const umount = `#!/bin/sh\necho "umount $*" >> "$FAKE_LOG"\n`;
  await fs.writeFile(join(dir, "bin/umount"), umount, { mode: 0o755 });
  await fs.writeFile(paths.source, CONFIG);
  await fs.writeFile(paths.copy, CONFIG);
  const tools = await packTools(dir);
  const hostVars = {
    agent_runner_spike_dragonball: true,
    agent_runner_spike_kata_prefix: join(dir, "kata"),
    agent_runner_spike_kata_cache_dir: join(dir, "cache"),
    agent_runner_spike_kata_config_dir: join(dir, "config"),
    agent_runner_spike_kata_tools_url: tools.url,
    agent_runner_spike_kata_tools_sha256: tools.sha256,
    [`${TEMPLATE}_pool`]: paths.pool,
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
    await fs.writeFile(paths.log, "");
    const vars = JSON.stringify({ ...hostVars, ...options.vars });
    const args = ["-i", "localhost,", "-c", "local", play, "-e", vars];
    const env = {
      ...process.env,
      ...options.env,
      PATH: `${join(dir, "bin")}${delimiter}${process.env["PATH"]}`,
      ANSIBLE_ROLES_PATH: join(dir, "roles"),
      FAKE_LOG: paths.log,
      FAKE_POOL: paths.pool,
    };
    const result = await promisify(execFile)(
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
    const log = await fs.readFile(paths.log, "utf8");
    const changed = Number(/changed=(\d+)/.exec(result.output)?.[1]);
    return { ...result, calls: log.split("\n").slice(0, -1), changed };
  }

  return { ...paths, run };
}

const ON = { [TEMPLATE]: true };
const TEMPLATES = "lever-template";

test("both levers are off by default, and the template size is the standard sandbox of cpu 1 and memory 2Gi", async () => {
  const defaults = await readDefaults();
  assert.deepEqual(
    [defaults[RECLAIM], defaults[TEMPLATE], defaults[SIZES]],
    [false, false, [{ cpus: 2, memory_mib: 2080 }]],
  );
});

test("with each lever unset, the copy is byte for byte the copy without levers, and each lever check is skipped", async () => {
  const node = await host();
  const run = await node.run("kata-config-copy");
  assert.equal(run.code, 0, run.output);
  const copy = await fs.readFile(node.copy, "utf8");
  assert.equal(copy, CONFIG.replace("3000", "30000"));
  assert.match(run.output, /for a lever that is on\] \*+\nskipping:/);
  assert.match(run.output, /for the VM template lever\] \*+\nskipping:/);
});

test.each([
  [RECLAIM, "reclaim_guest_freed_memory", "true"],
  [TEMPLATE, "enable_template", 'true\ntemplate_pool = "POOL"'],
])("%s turns on %s alone", async (lever, key, value) => {
  const node = await host();
  const run = await node.run("kata-config-copy", { vars: { [lever]: true } });
  assert.equal(run.code, 0, run.output);
  const on = `${key} = ${value.replace("POOL", node.pool)}`;
  const expected = CONFIG.replace("3000", "30000").replace(
    `${key} = false`,
    on,
  );
  assert.equal(await fs.readFile(node.copy, "utf8"), expected);
});

test("a configuration of another runtime takes no lever", async () => {
  const node = await host();
  const vars = { ...ON, [RECLAIM]: true, spike_config_levers: false };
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

test.each([
  [RECLAIM, "reclaim_guest_freed_memory"],
  [TEMPLATE, "enable_template"],
])(
  "a default with no line for %s stops the run and names it",
  async (lever, key) => {
    const node = await host();
    await fs.writeFile(node.source, "reconnect_timeout_ms = 3000\n");
    const run = await node.run("kata-config-copy", { vars: { [lever]: true } });
    assert.notEqual(run.code, 0);
    const message = `no line ${key} = false.*set ${lever} to false, then run the role again`;
    assert.match(run.output, new RegExp(message, "s"));
  },
);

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

test.each([RECLAIM, TEMPLATE])(
  "%s without the Dragonball flag is refused with the flag to add, before the run changes the host",
  async (lever) => {
    const node = await host();
    const snapshots = join(dirname(node.source), "snapshots");
    const vars = {
      [lever]: true,
      agent_runner_spike_dragonball: false,
      agent_runner_spike_snapshot: true,
      agent_runner_spike_snapshot_dir: snapshots,
    };
    const run = await node.run(undefined, { vars });
    assert.notEqual(run.code, 0);
    assert.match(run.output, /-e agent_runner_spike_dragonball=true/);
    await assert.rejects(fs.access(snapshots), run.output);
  },
);

test("the template lever makes one template for each size with the Dragonball configuration, and a second run makes none", async () => {
  const node = await host();
  const sizes = [
    { cpus: 2, memory_mib: 2080 },
    { cpus: 4, memory_mib: 4128 },
  ];
  const vars = { ...ON, [SIZES]: sizes };
  const first = await node.run(TEMPLATES, { vars });
  assert.equal(first.code, 0, first.output);
  assert.deepEqual(
    first.calls,
    sizes.map(
      (size) =>
        `kata-ctl factory init --config ${node.copy} --cpus ${size.cpus} --memory-mib ${size.memory_mib}`,
    ),
  );
  const second = await node.run(TEMPLATES, { vars });
  assert.deepEqual([second.calls, second.changed], [[], 0], second.output);
});

test("a changed configuration removes the old template and makes it again", async () => {
  const node = await host();
  await node.run(TEMPLATES, { vars: ON });
  await fs.appendFile(node.copy, "default_vcpus = 2\n");
  const run = await node.run(TEMPLATES, { vars: ON });
  assert.equal(run.calls[0], `umount --lazy ${node.pool}/vm-2080`);
  assert.match(run.calls[1] ?? "", /^kata-ctl factory init /);
});

test("check mode makes no template and reports the change", async () => {
  const node = await host();
  const run = await node.run(TEMPLATES, { vars: ON, check: true });
  assert.equal(run.code, 0, run.output);
  assert.deepEqual(run.calls, []);
  assert.ok(run.changed > 0, run.output);
  assert.equal(existsSync(node.pool), false);
});

test("check mode of the unset lever keeps each template and unmounts nothing", async () => {
  const node = await host();
  await node.run(TEMPLATES, { vars: ON });
  const run = await node.run(TEMPLATES, { check: true });
  assert.equal(run.code, 0, run.output);
  assert.deepEqual(run.calls, []);
  assert.ok(run.changed > 0, run.output);
  assert.equal(existsSync(join(node.pool, "vm-2080")), true);
});

test("a template that fails to start stops the run with the reason and the next step, and the next run tries again", async () => {
  const node = await host();
  const env = { FAKE_INIT_FAILS: "1" };
  const failed = await node.run(TEMPLATES, { vars: ON, env });
  assert.notEqual(failed.code, 0);
  assert.match(failed.output, /new template vm.*run the role again/s);
  const again = await node.run(TEMPLATES, { vars: ON });
  assert.match(again.calls.join(), /kata-ctl factory init /, again.output);
});

test("the lever unset unmounts each template and removes the pool and kata-ctl, and a second run changes nothing", async () => {
  const node = await host();
  await node.run(TEMPLATES, { vars: ON });
  const undo = await node.run(TEMPLATES);
  assert.equal(undo.code, 0, undo.output);
  assert.deepEqual(undo.calls, [`umount --lazy ${node.pool}/vm-2080`]);
  assert.deepEqual(
    [existsSync(node.pool), existsSync(node.kataCtl)],
    [false, false],
  );
  const second = await node.run(TEMPLATES);
  assert.deepEqual([second.calls, second.changed], [[], 0], second.output);
});

test("an empty size list is refused with the variable to set, before the run changes the templates", async () => {
  const node = await host();
  await node.run(TEMPLATES, { vars: ON });
  const run = await node.run(undefined, { vars: { ...ON, [SIZES]: [] } });
  assert.notEqual(run.code, 0);
  assert.match(run.output, /Set agent_runner_spike_lever_template_sizes to/);
  assert.deepEqual(run.calls, []);
  assert.equal(existsSync(join(node.pool, "vm-2080")), true);
  assert.equal(await fs.readFile(node.copy, "utf8"), CONFIG);
});
