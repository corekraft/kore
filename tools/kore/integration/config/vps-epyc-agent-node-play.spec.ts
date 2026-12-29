import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const hostsPath = "infra/hosts/vps";

type Play = {
  hosts: string;
  vars?: Record<string, unknown>;
  vars_files?: string[];
  roles: (string | { role: string; vars?: Record<string, unknown> })[];
};

async function playOf(hosts: string): Promise<Play> {
  const plays: Play[] = parse(
    await readFile(join(await findRoot(), hostsPath, "epyc.yaml"), "utf8"),
  );
  const play = plays.find((candidate) => candidate.hosts === hosts);
  assert.ok(play, `epyc.yaml has no play for ${hosts}`);
  return play;
}

function roleNames(play: Play): string[] {
  return play.roles.map((role) =>
    typeof role === "string" ? role : role.role,
  );
}

test("no play of epyc.yaml lists the role agent-sandbox-node, which the host never applied", async () => {
  const plays: Play[] = parse(
    await readFile(join(await findRoot(), hostsPath, "epyc.yaml"), "utf8"),
  );
  for (const play of plays) {
    assert.ok(
      !roleNames(play).includes("agent-sandbox-node"),
      `remove the role agent-sandbox-node from the play ${play.hosts} in epyc.yaml`,
    );
  }
});

test("the play of kore-agent-runner loads roles/k3s/defaults/main.yaml with vars_files", async () => {
  const play = await playOf("kore-agent-runner");
  assert.deepEqual(play.vars_files, ["roles/k3s/defaults/main.yaml"]);
});

test("the play of kore-epyc sets epyc_network_agent_node_flag to false", async () => {
  assert.equal(
    (await playOf("kore-epyc")).vars?.["epyc_network_agent_node_flag"],
    false,
  );
});

test("ansible-playbook --syntax-check on epyc.yaml exits 0 and prints playbook: epyc.yaml", async () => {
  const { stdout } = await run(
    "ansible-playbook",
    ["-i", "inventory.yaml", "epyc.yaml", "--syntax-check"],
    { cwd: join(await findRoot(), hostsPath) },
  );
  assert.match(stdout, /^playbook: epyc\.yaml$/m);
});
