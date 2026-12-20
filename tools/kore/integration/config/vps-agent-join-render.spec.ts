import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const playbookPath = "infra/hosts/vps/test/render-agent-join-access.yaml";
const templatePath = "infra/hosts/vps/test/agent-join-access.nft.j2";
const joinRules = [
  'iifname "incusbr-nonprod" oifname "incusbr-agents" ip saddr 10.81.0.10 ip daddr 10.82.0.10 tcp dport 10250 accept',
  'iifname "incusbr-nonprod" oifname "incusbr-agents" ip saddr 10.81.0.10 ip daddr 10.82.0.10 udp dport 8472 accept',
];

async function renderJoinAccess(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "agent-join-access-"));
  const out = join(dir, "agent-join-access.nft");
  try {
    const playbook = join(await findRoot(), playbookPath);
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      playbook,
      "-e",
      `out=${out}`,
    ]);
    return await readFile(out, "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function filesNaming(name: string, except: string[]): Promise<string[]> {
  const root = await findRoot();
  const hosts = join(root, "infra/hosts/vps");
  const named: string[] = [];
  for (const file of await readdir(hosts, { recursive: true })) {
    const absolute = join(hosts, file);
    const path = relative(root, absolute);
    if (except.includes(path) || !(await stat(absolute)).isFile()) {
      continue;
    }
    const content = await readFile(absolute, "utf8");
    if (path.includes(name) || content.includes(name)) {
      named.push(path);
    }
  }
  return named;
}

function rulesOf(rendered: string): string[] {
  return rendered
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

test("the render prints exactly the two kore-nonprod to kore-agent-runner rules for the default epyc_vms", async () => {
  assert.deepEqual(rulesOf(await renderJoinAccess()), joinRules);
});

test("the render holds no rule for the prod bridge and no rule for the prod address", async () => {
  const rendered = await renderJoinAccess();
  assert.doesNotMatch(rendered, /incusbr-prod/);
  assert.doesNotMatch(rendered, /10\.80\.0\.10/);
});

test("the render holds no drop, no policy, no flush and no delete, so the change only adds rules", async () => {
  assert.doesNotMatch(
    await renderJoinAccess(),
    /\b(drop|policy|flush|delete)\b/,
  );
});

test("no role, no play and no other template under infra/hosts/vps names agent-join-access, so nothing applies the render", async () => {
  assert.deepEqual(
    await filesNaming("agent-join-access", [templatePath, playbookPath]),
    [],
  );
});
