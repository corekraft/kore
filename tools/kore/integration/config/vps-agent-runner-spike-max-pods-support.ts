import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse, stringify } from "yaml";
import { findRoot } from "../../src/config/index.js";

export const FLAG = "agent_runner_spike_max_pods";
export const REMOVE = `${FLAG}_remove`;

const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
const RESTART = "Restart k3s of the agent runner spike";
const NODE_STATE = ["config.yaml.d", "capacity", "restarts"];
const scratch: string[] = [];
const limited: string[] = [];

async function removeAll(dirs: string[]): Promise<void> {
  for (const dir of dirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export const removeScratch = () => removeAll(scratch);
export const removeLimited = () => removeAll(limited);

async function copyNodeState(from: string, to: string): Promise<void> {
  for (const name of NODE_STATE) {
    await fs.cp(join(from, name), join(to, name), { recursive: true });
  }
}

interface Paths {
  readonly role: string;
  readonly roles: string;
  readonly bin: string;
  readonly play: string;
  readonly config: string;
  readonly capacity: string;
  readonly restarts: string;
  readonly broken: string;
  readonly restart: string;
}

function pathsOf(dir: string): Paths {
  return {
    role: join(dir, "roles/agent-runner-spike"),
    roles: join(dir, "roles"),
    bin: join(dir, "bin"),
    play: join(dir, "play.yaml"),
    config: join(dir, "config.yaml.d"),
    capacity: join(dir, "capacity"),
    restarts: join(dir, "restarts"),
    broken: join(dir, "restart-fails"),
    restart: join(dir, "restart.sh"),
  };
}

async function copyRole(paths: Paths, binary: string): Promise<void> {
  await fs.cp(join(await findRoot(), ROLE), paths.role, { recursive: true });
  for (const name of await fs.readdir(join(paths.role, "tasks"))) {
    const file = join(paths.role, "tasks", name);
    const text = await fs.readFile(file, "utf8");
    await fs.writeFile(
      file,
      text
        .replace(/^ *(owner|group): root\n/gm, "")
        .replaceAll("/usr/local/bin/k3s", binary),
    );
  }
}

async function keepPodLimitTasks(paths: Paths): Promise<void> {
  const file = join(paths.role, "tasks/main.yaml");
  const tasks = parse(await fs.readFile(file, "utf8")) as unknown[];
  const podLimit = tasks.filter((task) => JSON.stringify(task).includes(FLAG));
  await fs.writeFile(file, stringify(podLimit));
}

async function fakeNode(paths: Paths, k3sInstalled: boolean): Promise<void> {
  const answer = k3sInstalled ? `cat ${paths.capacity}` : "exit 127";
  await fs.writeFile(paths.capacity, "110");
  await fs.mkdir(paths.bin);
  await fs.writeFile(join(paths.bin, "k3s"), `#!/bin/sh\n${answer}\n`, {
    mode: 0o755,
  });
  await fs.writeFile(
    paths.restart,
    [
      `[ -e ${paths.broken} ] && exit 1`,
      `echo restart >> ${paths.restarts}`,
      `limit=$(cat ${paths.config}/*.yaml 2>/dev/null | sed -n 's/.*max-pods=//p')`,
      `printf '%s' "\${limit:-110}" > ${paths.capacity}`,
      "",
    ].join("\n"),
  );
  await fs.writeFile(
    join(paths.role, "handlers/main.yaml"),
    `- name: ${RESTART}\n  ansible.builtin.command: sh ${paths.restart}\n`,
  );
  await fs.writeFile(
    paths.play,
    "- hosts: localhost\n  gather_facts: false\n  roles: [agent-runner-spike]\n",
  );
}

interface Options {
  readonly check?: boolean;
}

async function converge(
  paths: Paths,
  vars: Readonly<Record<string, unknown>>,
  options: Options,
): Promise<{ readonly code: number; readonly output: string }> {
  const extra = JSON.stringify({
    agent_runner_spike_max_pods_dir: paths.config,
    ansible_python_interpreter: "{{ ansible_playbook_python }}",
    ...vars,
  });
  const args = ["-i", "localhost,", "-c", "local", paths.play, "-e", extra];
  const env = {
    ...process.env,
    ANSIBLE_PIPELINING: "True",
    ANSIBLE_ROLES_PATH: paths.roles,
    PATH: `${paths.bin}:${process.env["PATH"] ?? ""}`,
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

async function dropInsIn(config: string): Promise<Record<string, unknown>> {
  const names = await fs.readdir(config).catch(() => []);
  const entries = await Promise.all(
    names.map(async (name): Promise<[string, unknown]> => {
      const value: unknown = parse(
        await fs.readFile(join(config, name), "utf8"),
      );
      return [name, value];
    }),
  );
  return Object.fromEntries(entries);
}

interface Host {
  readonly k3sInstalled?: boolean;
  readonly wholeRole?: boolean;
  readonly from?: string;
}

export async function host({
  k3sInstalled = true,
  wholeRole = false,
  from,
}: Host = {}) {
  const dir = await fs.mkdtemp(join(tmpdir(), "max-pods-"));
  scratch.push(dir);
  const paths = pathsOf(dir);
  await copyRole(paths, join(paths.bin, k3sInstalled ? "k3s" : "absent"));
  if (!wholeRole) {
    await keepPodLimitTasks(paths);
  }
  await fakeNode(paths, k3sInstalled);
  if (from) {
    await copyNodeState(from, dir);
  }
  return {
    keep: async () => {
      const kept = await fs.mkdtemp(join(tmpdir(), "max-pods-limited-"));
      limited.push(kept);
      await copyNodeState(dir, kept);
      return kept;
    },
    run: (
      vars: Readonly<Record<string, unknown>> = {},
      options: Options = {},
    ) => converge(paths, vars, options),
    dropIns: () => dropInsIn(paths.config),
    restartCount: async () => {
      const text = await fs.readFile(paths.restarts, "utf8").catch(() => "");
      return text.split("\n").filter(Boolean).length;
    },
    podLimit: () => fs.readFile(paths.capacity, "utf8"),
    breakRestart: (fails: boolean) =>
      fails ? fs.writeFile(paths.broken, "") : fs.rm(paths.broken),
  };
}
