import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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
