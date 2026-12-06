import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const HOST_DIR = "infra/hosts/vps";
const ROLE_DIR = `${HOST_DIR}/roles/agent-panes`;
const TASKS = `${ROLE_DIR}/tasks/main.yaml`;
const WRAPPER = `${ROLE_DIR}/files/kore-agent-panes`;

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

test("the host configuration converges kore-vps with the agent-panes role, after incus that runs the agents VM", async () => {
  const site = await readRoot(`${HOST_DIR}/site.yaml`);
  const kvpsPlay = site.split("\n- name: ")[0] ?? "";
  const roles = kvpsPlay
    .split("\n")
    .filter((line) => /^ {4}- /.test(line))
    .map((line) => line.trim().slice(2));
  assert.ok(roles.includes("agent-panes"), "kore-vps applies agent-panes");
  assert.ok(
    roles.indexOf("incus") < roles.indexOf("agent-panes"),
    "agent-panes comes after incus",
  );
});

test("the role installs the wrapper at the path the reboot playbook calls, root-owned and executable", async () => {
  const tasks = await readRoot(TASKS);
  assert.equal(
    tasks,
    [
      "- name: Install the agent pane interface the kernel reboot playbook calls",
      "  ansible.builtin.copy:",
      "    src: kore-agent-panes",
      "    dest: /usr/local/bin/kore-agent-panes",
      "    owner: root",
      "    group: root",
      '    mode: "0755"',
      "",
    ].join("\n"),
  );
});

test("the reboot playbook's default pane command is the path the role installs", async () => {
  const playbook = await readRoot(`${HOST_DIR}/reboot.yaml`);
  assert.match(
    playbook,
    /^ {4}kore_agent_panes_command: \/usr\/local\/bin\/kore-agent-panes$/m,
  );
});

test("the wrapper reaches the panes inside the kore-agents VM: it runs the harness as the agent through incus", async () => {
  const script = await readRoot(WRAPPER);
  assert.match(
    script,
    /^exec incus exec kore-agents -- runuser -u agent -- env -u HC_TERMINAL_ID\b/m,
  );
  assert.match(
    script,
    /cd "\$HOME\/development\/corekraft\/kore" && exec node skills\/bin\/harness\.mjs panes "\$@"/,
  );
  assert.match(script, /HOME=\/home\/agent PATH=\/home\/agent\/\.local\/bin:/);
});

test("the wrapper accepts only stop and restart, and passes the arguments on unchanged, so stop's --yes reaches the harness", async () => {
  const script = await readRoot(WRAPPER);
  assert.match(script, /^ {2}stop \| restart\) ;;$/m);
  assert.match(script, /^ {2}\*\)$/m);
  assert.match(script, /^ {4}exit 2$/m);
  assert.match(script, / kore-agent-panes "\$@"$/m);
});

test("the wrapper carries no comments beyond its shebang", async () => {
  const script = await readRoot(WRAPPER);
  const body = script.split("\n").slice(1).join("\n");
  assert.doesNotMatch(body, /^\s*#/m);
  assert.doesNotMatch(body, / #/);
});
