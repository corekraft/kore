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

test("epyc.yaml lists the role agent-sandbox-node in the play of kore-agent-runner, after agents-housekeeping", async () => {
  const names = roleNames(await playOf("kore-agent-runner"));
  assert.equal(
    names[names.indexOf("agents-housekeeping") + 1],
    "agent-sandbox-node",
  );
});

test("the play of kore-agent-runner loads roles/k3s/defaults/main.yaml with vars_files and sets agent_sandbox_node_join to false", async () => {
  const play = await playOf("kore-agent-runner");
  assert.deepEqual(play.vars_files, ["roles/k3s/defaults/main.yaml"]);
  assert.deepEqual(
    play.roles.filter(
      (role) => typeof role !== "string" && role.role === "agent-sandbox-node",
    ),
    [
      {
        role: "agent-sandbox-node",
        vars: { agent_sandbox_node_join: false },
      },
    ],
  );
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
