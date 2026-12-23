import { execFile } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const rolePath = "infra/hosts/vps/roles/agent-sandbox-node";

export async function readRole<T>(file: string): Promise<T> {
  return parse(await readFile(join(await findRoot(), rolePath, file), "utf8"));
}

export async function withDir<T>(use: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "agent-sandbox-node-"));
  try {
    return await use(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function runRole(
  vars: string[],
  options: string[] = [],
  token = "",
): Promise<string> {
  return withDir(async (dir) => {
    const playbook = join(dir, "play.yaml");
    await writeFile(
      playbook,
      [
        "- hosts: localhost",
        "  gather_facts: false",
        "  roles:",
        `    - ${JSON.stringify(join(await findRoot(), rolePath))}`,
        "",
      ].join("\n"),
    );
    try {
      const { stdout } = await run(
        "ansible-playbook",
        [
          "-i",
          "localhost,",
          "-c",
          "local",
          ...options,
          playbook,
          ...vars.flatMap((value) => ["-e", value]),
        ],
        { env: { ...process.env, AGENT_NODE_K3S_TOKEN: token } },
      );
      return stdout;
    } catch (error) {
      const failure = error as { stdout?: string; stderr?: string };
      return `${failure.stdout ?? ""}${failure.stderr ?? ""}`;
    }
  });
}

export const token = ["fake", "join", "token"].join("-");

export async function writeStub(path: string, body: string): Promise<void> {
  await writeFile(path, `#!/bin/sh\n${body}\n`);
  await chmod(path, 0o700);
}

export async function withStubs<T>(
  bodies: { installer?: string; k3s?: string },
  use: (stubs: { vars: string[]; calls: () => Promise<string> }) => Promise<T>,
): Promise<T> {
  return withDir(async (dir) => {
    const calls = join(dir, "calls");
    await writeFile(calls, "");
    const record = (line: string) => `echo "${line}" >>'${calls}'`;
    const stubs = {
      installer: `${record("installer")}\n${bodies.installer ?? "exit 0"}`,
      systemctl: record("systemctl $*"),
      k3s: `${record("k3s $*")}\n${bodies.k3s ?? "exit 0"}`,
    };
    for (const [name, body] of Object.entries(stubs)) {
      await writeStub(join(dir, name), body);
    }
    return use({
      vars: [
        `agent_sandbox_node_installer_path=${join(dir, "installer")}`,
        `agent_sandbox_node_systemctl=${join(dir, "systemctl")}`,
        `agent_sandbox_node_k3s=${join(dir, "k3s")}`,
      ],
      calls: () => readFile(calls, "utf8"),
    });
  });
}

export async function installWith(
  bodies: { installer?: string; k3s?: string },
  vars: string[] = [],
  options: string[] = [],
): Promise<{ output: string; calls: string }> {
  return withStubs(bodies, async (stubs) => {
    const output = await runRole(
      [
        "agent_sandbox_node_join=true",
        "k3s_version=v0.0.0+k3s0",
        ...stubs.vars,
        ...vars,
      ],
      ["--start-at-task", "Install the k3s agent", ...options],
      token,
    );
    return { output, calls: await stubs.calls() };
  });
}
