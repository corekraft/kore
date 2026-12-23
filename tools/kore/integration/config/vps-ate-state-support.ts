import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

export const GIB = 1024 ** 3;
const scratch: string[] = [];

export async function removeScratch(): Promise<void> {
  for (const dir of scratch.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export interface RunResult {
  readonly code: number;
  readonly output: string;
}

export async function scratchHost(fakes: Readonly<Record<string, string>>) {
  const dir = await fs.mkdtemp(join(tmpdir(), "ate-state-"));
  scratch.push(dir);
  const at = (name: string) => join(dir, name);
  const read = (name: string) =>
    fs.readFile(at(name), "utf8").catch(() => undefined);
  await fs.mkdir(at("bin"));
  for (const [name, body] of Object.entries(fakes)) {
    const script = `#!/bin/sh\nS='${dir}'\n${body}\n`;
    await fs.writeFile(at(`bin/${name}`), script, { mode: 0o755 });
  }

  async function play(
    extra: Readonly<Record<string, unknown>>,
    check = false,
  ): Promise<RunResult> {
    const args = ["-i", "localhost,", "-c", "local", at("play.yaml")];
    args.push("-e", JSON.stringify(extra), ...(check ? ["--check"] : []));
    const env = {
      ...process.env,
      ANSIBLE_ROLES_PATH: at("roles"),
      PATH: `${at("bin")}:${process.env["PATH"] ?? ""}`,
    };
    return promisify(execFile)("ansible-playbook", args, { env }).then(
      ({ stdout }) => ({ code: 0, output: stdout }),
      (error: { code: number; stdout: string }) => ({
        code: error.code,
        output: error.stdout,
      }),
    );
  }

  return {
    play,
    path: at,
    calls: async () => (await read("calls"))?.trim().split("\n") ?? [],
    read,
    write: (name: string, content: string) => fs.writeFile(at(name), content),
    exists: async (name: string) => (await read(name)) !== undefined,
  };
}

const fakes: Readonly<Record<string, string>> = {
  findmnt: `[ -e "$S/mounted" ] && echo source && exit 0; exit 1`,
  lsattr: `if [ -e "$S/immutable" ]; then echo "----i--- $2"; else echo "-------- $2"; fi`,
  chattr: `echo "chattr $1" >> "$S/calls"; [ -e "$S/lock-fails" ] || touch "$S/immutable"`,
  test: `[ -e "$S/immutable" ] && exit 1; exit 0`,
  stat: `[ -e "$5.kind" ] && cat "$5.kind" && exit 0; exec /usr/bin/stat "$@"`,
  blkid: `[ -s "$5" ] && cat "$5" && exit 0; exit 2`,
  blockdev: `cat "$2.size"`,
  "mkfs.ext4": `echo "mkfs $2 $3" >> "$S/calls"; printf 'TYPE=ext4\\nLABEL=%s\\n' "$3" > "$4"`,
};

const fakeSystemd = (dir: string) => `#!/usr/bin/python
from pathlib import Path
from ansible.module_utils.basic import AnsibleModule

arguments = {"name": {}, "state": {}, "enabled": {"type": "bool"}}
module = AnsibleModule(argument_spec=arguments)
name, state, enabled = (module.params[key] for key in arguments)
home = Path("${dir}")
with home.joinpath("calls").open("a") as calls:
    calls.write(f"{state} {name} enabled={enabled}\\n")
mounted = home / "mounted"
mounted.touch() if state == "started" else mounted.unlink(missing_ok=True)
module.exit_json(changed=True)
`;

const reloadTasks = (calls: string) => `- name: Reload the fake host
  ansible.builtin.shell: echo reload >> '${calls}'
  changed_when: false
`;

export async function host() {
  const node = await scratchHost(fakes);
  const role = node.path("roles/ate-state");
  const source = join(await findRoot(), "infra/hosts/vps/roles/ate-state");
  await fs.cp(source, role, { recursive: true });
  for (const name of await fs.readdir(join(role, "tasks"))) {
    const file = join(role, "tasks", name);
    const text = await fs.readFile(file, "utf8");
    await fs.writeFile(file, text.replace(/^ *(owner|group): root\n/gm, ""));
  }
  const systemd = join(role, "tasks/systemd.yaml");
  const real = await fs.readFile(systemd, "utf8");
  await fs.writeFile(
    systemd,
    real.replace("ansible.builtin.systemd:", "fake_systemd:"),
  );
  await fs.mkdir(join(role, "library"));
  await fs.writeFile(
    join(role, "library/fake_systemd.py"),
    fakeSystemd(node.path("")),
  );
  await fs.writeFile(
    join(role, "tasks/reload.yaml"),
    reloadTasks(node.path("calls")),
  );
  await fs.mkdir(node.path("units"));
  await node.write(
    "play.yaml",
    "- hosts: localhost\n  gather_facts: false\n  roles: [ate-state]\n",
  );

  return {
    ...node,
    run: (
      vars: Readonly<Record<string, unknown>> = {},
      options: { readonly check?: boolean } = {},
    ) =>
      node.play(
        {
          ate_state_dir: node.path("state"),
          ate_state_unit_dir: node.path("units"),
          ate_state_device: node.path("disk"),
          ...vars,
        },
        options.check,
      ),
    unit: () => node.read("units/var-lib-ate.mount"),
    attachDisk: async (holds = "", sizeGib = 30) => {
      await node.write("disk", holds);
      await node.write("disk.kind", "block special file");
      await node.write("disk.size", `${sizeGib * GIB}`);
    },
  };
}
