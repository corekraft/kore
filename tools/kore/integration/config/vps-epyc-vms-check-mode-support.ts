import { execFile } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

export interface Vm {
  readonly cpus: string;
  readonly memory: string;
  readonly status: "RUNNING" | "STOPPED";
}

export type Fixture = Readonly<Record<string, Vm>>;

interface HostOptions {
  readonly incusInstalled?: boolean;
}

interface RunOptions {
  readonly check?: boolean;
}

interface Paths {
  readonly dir: string;
  readonly bin: string;
  readonly state: string;
  readonly play: string;
  readonly pubkey: string;
  readonly incusInstalled: boolean;
}

const READ_CALL = /^(info|list|config get|config device list|storage volume show) /;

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
      '      device)',
      '        case "$3" in',
      '          list) cat "$state/vm/$4/devices" 2>/dev/null; exit 0 ;;',
      '          add) echo "$5" >> "$state/vm/$4/devices"; exit 0 ;;',
      '        esac ;;',
  "    esac ;;",
  "  storage)",
  '    if [ "$2" = volume ] && [ "$3" = show ]; then [ -e "$state/volume/$5" ] && exit 0; echo "Error: Storage volume not found" >&2; exit 1; fi',
  '    if [ "$2" = volume ] && [ "$3" = create ]; then mkdir -p "$state/volume"; touch "$state/volume/$5"; exit 0; fi',
  "    exit 2 ;;",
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

export async function removeScratch(): Promise<void> {
  for (const dir of scratch.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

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
  const entries = await fs.readdir(dir, { withFileTypes: true });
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

async function isExecutable(path: string): Promise<boolean> {
  return fs.access(path, fsConstants.X_OK).then(
    () => true,
    () => false,
  );
}

async function onPath(program: string): Promise<string> {
  for (const dir of (process.env["PATH"] ?? "").split(":")) {
    const candidate = join(dir, program);
    if (await isExecutable(candidate)) {
      return candidate;
    }
  }
  throw new Error(`${program} is not on PATH, so the spec cannot start it`);
}

async function pathWithout(program: string): Promise<string> {
  const kept: string[] = [];
  for (const dir of (process.env["PATH"] ?? "").split(":")) {
    if (!(await isExecutable(join(dir, program)))) {
      kept.push(dir);
    }
  }
  return kept.join(":");
}

async function stage(fixture: Fixture, options: HostOptions): Promise<Paths> {
  const dir = await fs.mkdtemp(join(tmpdir(), "epyc-vms-check-mode-"));
  scratch.push(dir);
  const paths: Paths = {
    dir,
    bin: join(dir, "bin"),
    state: join(dir, "state"),
    play: join(dir, "play.yaml"),
    pubkey: join(dir, "id_ed25519.pub"),
    incusInstalled: options.incusInstalled ?? true,
  };
  const root = await findRoot();
  await fs.mkdir(paths.bin);
  await fs.mkdir(paths.state);
  if (paths.incusInstalled) {
    await fs.writeFile(join(paths.bin, "incus"), FAKE_INCUS, { mode: 0o755 });
  }
  await fs.writeFile(paths.pubkey, "ssh-ed25519 fake-key test@localhost\n");
  for (const [name, vm] of Object.entries(fixture)) {
    await writeVm(paths.state, name, vm);
  }
  await fs.writeFile(paths.play, playText(root));
  await fs.mkdir(join(dir, "templates"));
  await fs.copyFile(
    join(root, "infra/hosts/vps/roles/epyc-vms/templates/instance.yaml.j2"),
    join(dir, "templates/instance.yaml.j2"),
  );
  return paths;
}

async function converge(paths: Paths, options: RunOptions) {
  const args = [
    "-i",
    "localhost,",
    "-c",
    "local",
    paths.play,
    "-e",
    JSON.stringify({ epyc_vms_ssh_pubkey_file: paths.pubkey }),
  ];
  const env = {
    ...process.env,
    PATH: paths.incusInstalled
      ? `${paths.bin}:${process.env["PATH"] ?? ""}`
      : `${paths.bin}:${await pathWithout("incus")}`,
    STATE_DIR: paths.state,
  };
  return promisify(execFile)(
    await onPath("ansible-playbook"),
    options.check ? [...args, "--check", "--diff"] : args,
    { env, cwd: paths.dir },
  ).then(
    ({ stdout, stderr }) => ({ code: 0, output: stdout + stderr }),
    (error: { code: number; stdout: string; stderr: string }) => ({
      code: error.code,
      output: error.stdout + error.stderr,
    }),
  );
}

async function callsOf(state: string): Promise<string[]> {
  const text = await fs
    .readFile(join(state, "calls"), "utf8")
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        return "";
      }
      throw error;
    });
  return text.split("\n").filter(Boolean);
}

export async function host(fixture: Fixture, options: HostOptions = {}) {
  const paths = await stage(fixture, options);
  return {
    run: (runOptions: RunOptions = {}) => converge(paths, runOptions),
    calls: () => callsOf(paths.state),
    writes: async () =>
      (await callsOf(paths.state)).filter((line) => !READ_CALL.test(line)),
    state: () => snapshot(paths.state),
    breakDaemon: (down: boolean) =>
      down
        ? fs.writeFile(join(paths.state, "daemon-down"), "")
        : fs.rm(join(paths.state, "daemon-down"), { force: true }),
  };
}
