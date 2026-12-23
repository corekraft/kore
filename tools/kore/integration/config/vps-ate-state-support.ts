import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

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
};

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
          ...vars,
        },
        options.check,
      ),
  };
}
