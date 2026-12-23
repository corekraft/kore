import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

interface Vm {
  readonly cpus: string;
  readonly memory: string;
  readonly status: "RUNNING" | "STOPPED";
}

type Fixture = Readonly<Record<string, Vm>>;

const READ_CALL = /^(info|list|config get) /;

const FAKE_INCUS = [
  "#!/bin/sh",
  'state="$STATE_DIR"',
  'echo "$*" >> "$state/calls"',
  'case "$1" in',
  "  info)",
  '    if [ -e "$state/daemon-down" ]; then echo "Error: Failed to connect to the Incus daemon" >&2; exit 1; fi',
  '    if [ -d "$state/vm/$2" ]; then echo "Name: $2"; exit 0; fi',
  '    echo "Error: Failed to fetch instance \\"$2\\": Instance not found" >&2',
  "    exit 1 ;;",
  "  config)",
  '    case "$2" in',
  '      get) cat "$state/vm/$3/$4" 2>/dev/null; exit 0 ;;',
  '      set) key="${4%%=*}"; value="${4#*=}"; printf \'%s\' "$value" > "$state/vm/$3/$key"; exit 0 ;;',
  "    esac ;;",
  "  launch)",
  '    home="$state/vm/$3"',
  '    mkdir -p "$home"',
  "    cfg=$(cat)",
  '    printf \'%s\\n\' "$cfg" | awk -F\': \' \'/limits.cpu:/{gsub(/"/,"",$2); printf "%s", $2}\' > "$home/limits.cpu"',
  "    printf '%s\\n' \"$cfg\" | awk -F': ' '/limits.memory:/{printf \"%s\", $2}' > \"$home/limits.memory\"",
  '    printf RUNNING > "$home/status"',
  "    exit 0 ;;",
  "  list)",
  '    cat "$state/vm/$2/status"; exit 0 ;;',
  "  start)",
  '    printf RUNNING > "$state/vm/$2/status"; exit 0 ;;',
  "  *)",
  '    echo "The fake incus has no command: $*" >&2',
  "    exit 2 ;;",
  "esac",
  "",
].join("\n");

const scratch: string[] = [];

afterEach(async () => {
  for (const dir of scratch.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

function playText(root: string): string {
  const tasks = join(root, "infra/hosts/vps/roles/epyc-vms/tasks/vm.yaml");
  const defaults = join(
    root,
    "infra/hosts/vps/roles/epyc-vms/defaults/main.yaml",
  );
  return [
    "- hosts: localhost",
    "  gather_facts: false",
    "  vars_files:",
    `    - ${defaults}`,
    "  tasks:",
    `    - ansible.builtin.include_tasks: ${tasks}`,
    '      loop: "{{ epyc_vms }}"',
    "      loop_control:",
    "        loop_var: vm",
    '        label: "{{ vm.name }}"',
    "",
  ].join("\n");
}

async function writeVm(state: string, name: string, vm: Vm): Promise<void> {
  const home = join(state, "vm", name);
  await fs.mkdir(home, { recursive: true });
  await fs.writeFile(join(home, "limits.cpu"), vm.cpus);
  await fs.writeFile(join(home, "limits.memory"), vm.memory);
  await fs.writeFile(join(home, "status"), vm.status);
}

async function snapshot(dir: string): Promise<Record<string, string>> {
  const entries = await fs
    .readdir(dir, { withFileTypes: true })
    .catch(() => []);
  const found: Record<string, string> = {};
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      Object.assign(found, await snapshot(path));
    } else if (entry.name !== "calls") {
      found[path] = await fs.readFile(path, "utf8");
    }
  }
  return found;
}

interface Options {
  readonly check?: boolean;
}

interface HostOptions {
  readonly incusInstalled?: boolean;
}

async function host(
  fixture: Fixture,
  { incusInstalled = true }: HostOptions = {},
) {
  const dir = await fs.mkdtemp(join(tmpdir(), "epyc-vms-check-mode-"));
  scratch.push(dir);
  const bin = join(dir, "bin");
  const state = join(dir, "state");
  const pubkey = join(dir, "id_ed25519.pub");
  await fs.mkdir(bin);
  await fs.mkdir(state);
  if (incusInstalled) {
    await fs.writeFile(join(bin, "incus"), FAKE_INCUS, { mode: 0o755 });
  }
  await fs.writeFile(pubkey, "ssh-ed25519 fake-key test@localhost\n");
  for (const [name, vm] of Object.entries(fixture)) {
    await writeVm(state, name, vm);
  }
  const play = join(dir, "play.yaml");
  const root = await findRoot();
  await fs.writeFile(play, playText(root));
  await fs.mkdir(join(dir, "templates"));
  await fs.copyFile(
    join(root, "infra/hosts/vps/roles/epyc-vms/templates/instance.yaml.j2"),
    join(dir, "templates/instance.yaml.j2"),
  );

  async function calls(): Promise<string[]> {
    const text = await fs
      .readFile(join(state, "calls"), "utf8")
      .catch(() => "");
    return text.split("\n").filter(Boolean);
  }

  return {
    run: async (options: Options = {}) => {
      const args = [
        "-i",
        "localhost,",
        "-c",
        "local",
        play,
        "-e",
        JSON.stringify({ epyc_vms_ssh_pubkey_file: pubkey }),
      ];
      const env = {
        ...process.env,
        PATH: `${bin}:${process.env["PATH"] ?? ""}`,
        STATE_DIR: state,
      };
      return promisify(execFile)(
        "ansible-playbook",
        options.check ? [...args, "--check", "--diff"] : args,
        { env, cwd: dir },
      ).then(
        ({ stdout, stderr }) => ({ code: 0, output: stdout + stderr }),
        (error: { code: number; stdout: string; stderr: string }) => ({
          code: error.code,
          output: error.stdout + error.stderr,
        }),
      );
    },
    calls,
    breakDaemon: (down: boolean) =>
      down
        ? fs.writeFile(join(state, "daemon-down"), "")
        : fs.rm(join(state, "daemon-down"), { force: true }),
    writes: async () => (await calls()).filter((line) => !READ_CALL.test(line)),
    state: () => snapshot(state),
  };
}

const OLD_SIZES: Fixture = {
  "kore-prod": { cpus: "12", memory: "32GiB", status: "RUNNING" },
  "kore-nonprod": { cpus: "12", memory: "24GiB", status: "RUNNING" },
  "kore-agent-runner": { cpus: "24", memory: "60GiB", status: "RUNNING" },
};

test("a check-mode run prints the wanted and the present size of each VM and names each difference", async () => {
  const node = await host(OLD_SIZES);
  const result = await node.run({ check: true });
  assert.equal(result.code, 0, result.output);
  for (const line of [
    "kore-prod memory: wanted 24GiB, present 32GiB. Difference: a normal run sets memory to 24GiB.",
    "kore-prod cpus: wanted 12, present 12. No difference.",
    "kore-nonprod memory: wanted 32GiB, present 24GiB. Difference: a normal run sets memory to 32GiB.",
    "kore-nonprod cpus: wanted 12, present 12. No difference.",
    "kore-agent-runner cpus: wanted 32, present 24. Difference: a normal run sets cpus to 32.",
    "kore-agent-runner memory: wanted 60GiB, present 60GiB. No difference.",
  ]) {
    assert.ok(result.output.includes(line), `the dry run prints: ${line}`);
  }
});

test("a check-mode run says that a VM the role would create is absent and names the sizes it would give it", async () => {
  const node = await host({
    "kore-prod": { cpus: "12", memory: "24GiB", status: "RUNNING" },
  });
  const result = await node.run({ check: true });
  assert.equal(result.code, 0, result.output);
  assert.ok(
    result.output.includes(
      "kore-nonprod is absent. Difference: a normal run creates it with 12 cpus and 32GiB memory.",
    ),
    result.output,
  );
  assert.ok(
    result.output.includes(
      "kore-agent-runner is absent. Difference: a normal run creates it with 32 cpus and 60GiB memory.",
    ),
    result.output,
  );
});

test("a check-mode run stops and says what Incus reported when it cannot read a VM, and never calls that VM absent", async () => {
  const node = await host(OLD_SIZES);
  await node.breakDaemon(true);
  const result = await node.run({ check: true });
  assert.notEqual(result.code, 0, result.output);
  assert.ok(
    result.output.includes(
      "kore-prod cannot be read, so the dry run cannot give its size. Incus said: Error: Failed to connect to the Incus daemon.",
    ),
    result.output,
  );
  assert.doesNotMatch(result.output, /is absent/);
  assert.deepEqual(await node.writes(), []);
});

test("a check-mode run on a host with no incus program stops and says that Incus is not installed or not on the path", async () => {
  const node = await host(OLD_SIZES, { incusInstalled: false });
  const result = await node.run({ check: true });
  assert.notEqual(result.code, 0, result.output);
  assert.ok(
    result.output.includes(
      "kore-prod cannot be read, so the dry run cannot give its size. Incus said: ",
    ),
    result.output,
  );
  assert.ok(
    result.output.includes(
      "Check that Incus is installed and runs on kore-epyc",
    ),
    result.output,
  );
  assert.doesNotMatch(result.output, /is absent/);
  assert.deepEqual(await node.writes(), []);
});

test("a check-mode run calls no Incus command that writes and changes no VM", async () => {
  const node = await host({
    ...OLD_SIZES,
    "kore-nonprod": { cpus: "12", memory: "24GiB", status: "STOPPED" },
  });
  const before = await node.state();
  const result = await node.run({ check: true });
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(await node.writes(), []);
  assert.deepEqual(await node.state(), before);
});

test("a normal run sets the sizes that differ, creates a missing VM and starts a stopped one, then changes nothing on a rerun", async () => {
  const node = await host({
    "kore-prod": { cpus: "12", memory: "32GiB", status: "RUNNING" },
    "kore-nonprod": { cpus: "12", memory: "24GiB", status: "STOPPED" },
  });
  const first = await node.run();
  assert.equal(first.code, 0, first.output);
  assert.doesNotMatch(first.output, /Difference:/);
  const calls = await node.calls();
  for (const call of [
    "config set kore-prod limits.memory=24GiB",
    "config set kore-nonprod limits.memory=32GiB",
    "start kore-nonprod",
    "launch images:debian/13/cloud kore-agent-runner --vm",
  ]) {
    assert.ok(calls.includes(call), `the normal run makes: ${call}`);
  }

  const writesBefore = (await node.writes()).length;
  const again = await node.run();
  assert.equal(again.code, 0, again.output);
  assert.equal((await node.writes()).length, writesBefore);
});
