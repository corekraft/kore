import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const ROLE = "infra/hosts/vps/roles/runner-cluster-access";

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

function taskBlock(tasks: string, name: string): string {
  const block = tasks.split(`- name: ${name}\n`)[1]?.split("\n- name:")[0];
  assert.ok(block, `task "${name}" exists`);
  return block;
}

test("the role runs only in the agent runner's play, names kore-nonprod and no other cluster, and every task delegates there", async () => {
  const plays = ("\n" + (await readRoot("infra/hosts/vps/epyc.yaml")))
    .split("\n- name: ")
    .filter((play) => /^\s+- runner-cluster-access$/m.test(play));
  assert.equal(plays.length, 1);
  assert.match(plays[0] ?? "", /^ {2}hosts: kore-agent-runner$/m);
  for (const file of ["defaults/main.yaml", "tasks/main.yaml", "templates/kore-runner-rbac.yaml.j2", "templates/kubeconfig.yaml.j2"]) {
    assert.doesNotMatch(await readRoot(`${ROLE}/${file}`), /kore-prod|kore-vps/, file);
  }
  const tasks = await readRoot(`${ROLE}/tasks/main.yaml`);
  const targets = [...tasks.matchAll(/^ {2}delegate_to: (.*)$/gm)].map((match) => match[1]);
  assert.ok(targets.length > 0, "a task delegates to the cluster");
  for (const target of targets) {
    assert.equal(target, '"{{ epyc_runner_cluster }}"');
  }
  assert.match(await readRoot(`${ROLE}/defaults/main.yaml`), /^epyc_runner_cluster: kore-nonprod$/m);
});

test("the role grants no cluster-admin, its one cluster-wide grant is create on namespaces, and its namespaced grant sits in the proof namespace alone", async () => {
  const rbac = await readRoot(`${ROLE}/templates/kore-runner-rbac.yaml.j2`);
  assert.doesNotMatch(rbac, /cluster-admin|\*/);
  assert.equal(rbac.match(/^kind: ClusterRoleBinding$/gm)?.length, 1);
  assert.equal(rbac.match(/^kind: RoleBinding$/gm)?.length, 1);
  assert.match(rbac, /resources: \[namespaces\], verbs: \[create\]\}$/m);
  assert.match(rbac, /^ {2}namespace: \{\{ epyc_runner_proof_namespace \}\}$/m);
  assert.match(rbac, /^ {4}kind: Group\n {4}name: \{\{ epyc_runner_group \}\}$/m);
  const defaults = await readRoot(`${ROLE}/defaults/main.yaml`);
  assert.match(defaults, /^epyc_runner_group: kore-runner$/m);
  assert.match(defaults, /^epyc_runner_proof_namespace: golden-path-proof$/m);
});

test("no_log and diff false sit on the tasks that carry key or certificate material, and on no other task", async () => {
  const tasks = await readRoot(`${ROLE}/tasks/main.yaml`);
  for (const name of [
    "Make the runner's client key",
    "Own the runner's client key",
    "Make the certificate request from the runner's client key",
    "Sign the runner's certificate on kore-nonprod",
    "Write the runner's client certificate",
    "Read the runner's client key for the kubeconfig",
    "Write the runner's kubeconfig for kore-nonprod",
  ]) {
    const block = taskBlock(tasks, name);
    assert.match(block, /^ {2}no_log: true$/m, name);
    assert.match(block, /^ {2}diff: false$/m, name);
  }
  for (const name of [
    "Read how long the runner's client certificate has left",
    "Look for the runner's kubeconfig",
    "Note whether the runner's client certificate is issued this run",
    "Read the server CA of kore-nonprod for the runner's kubeconfig",
  ]) {
    assert.doesNotMatch(taskBlock(tasks, name), /^ {2}no_log: true$/m, name);
  }
});

test("the expiry check fails the run on any return code but 0 and 1, so an openssl error never reissues the certificate", async () => {
  const tasks = await readRoot(`${ROLE}/tasks/main.yaml`);
  const check = taskBlock(tasks, "Read how long the runner's client certificate has left");
  assert.match(check, /^ {2}failed_when: epyc_runner_cert_due\.rc not in \[0, 1\]$/m);
  assert.doesNotMatch(check, /failed_when: false/);
});

test("stdin goes under the command module, never at task level, in the signing and the access apply tasks", async () => {
  const tasks = await readRoot(`${ROLE}/tasks/main.yaml`);
  for (const name of [
    "Sign the runner's certificate on kore-nonprod",
    "Apply the runner's access on kore-nonprod",
  ]) {
    const block = taskBlock(tasks, name);
    assert.doesNotMatch(block, /^ {2}stdin: /m, name);
    assert.match(block, /^ {4}stdin: /m, name);
  }
});

test("the signing command passes no extension flag, so the VM's openssl accepts it, and the client certificate needs none", async () => {
  const tasks = await readRoot(`${ROLE}/tasks/main.yaml`);
  assert.doesNotMatch(
    taskBlock(tasks, "Sign the runner's certificate on kore-nonprod"),
    /-addext/,
  );
});

test("the certificate is valid for 30 days and is issued again when fewer than 7 days remain", async () => {
  const defaults = await readRoot(`${ROLE}/defaults/main.yaml`);
  assert.match(defaults, /^epyc_runner_cert_days: 30$/m);
  assert.match(defaults, /^epyc_runner_renew_within_seconds: 604800$/m);
  const tasks = await readRoot(`${ROLE}/tasks/main.yaml`);
  assert.match(
    taskBlock(tasks, "Read how long the runner's client certificate has left"),
    /-checkend\n {6}- "\{\{ epyc_runner_renew_within_seconds \}\}"/,
  );
  assert.match(
    taskBlock(tasks, "Sign the runner's certificate on kore-nonprod"),
    /-days\n {6}- "\{\{ epyc_runner_cert_days \}\}"/,
  );
});

test("a run with more than 7 days left changes nothing: the key, the certificate and the kubeconfig are written only when issued", async () => {
  const tasks = await readRoot(`${ROLE}/tasks/main.yaml`);
  for (const name of [
    "Sign the runner's certificate on kore-nonprod",
    "Write the runner's client certificate",
    "Write the runner's kubeconfig for kore-nonprod",
  ]) {
    assert.match(taskBlock(tasks, name), /^ {2}when: epyc_runner_issue \| bool$/m, name);
  }
  assert.match(taskBlock(tasks, "Make the runner's client key"), /creates: "\{\{ epyc_runner_key \}\}"/);
});

test("the kubeconfig names the context kore-nonprod and the server at its own address, and the file is mode 0600 owned by the runner user", async () => {
  const template = await readRoot(`${ROLE}/templates/kubeconfig.yaml.j2`);
  assert.match(template, /^ {2}- name: \{\{ epyc_runner_cluster \}\}$/m);
  assert.match(template, /^ {6}server: https:\/\/\{\{ epyc_runner_api_address \}\}:6443$/m);
  const defaults = await readRoot(`${ROLE}/defaults/main.yaml`);
  assert.match(defaults, /^epyc_runner_api_address: "\{\{ hostvars\[epyc_runner_cluster\]\.ansible_host \}\}"$/m);
  const write = taskBlock(await readRoot(`${ROLE}/tasks/main.yaml`), "Write the runner's kubeconfig for kore-nonprod");
  assert.match(write, /^ {4}mode: "0600"$/m);
  assert.match(write, /^ {4}owner: "\{\{ epyc_runner_user \}\}"$/m);
});

test("a second run reports no change from the cluster access, because kubectl says unchanged", async () => {
  const tasks = await readRoot(`${ROLE}/tasks/main.yaml`);
  assert.match(
    taskBlock(tasks, "Apply the runner's access on kore-nonprod"),
    /^ {2}changed_when: "'created' in epyc_runner_binding\.stdout or 'configured' in epyc_runner_binding\.stdout"$/m,
  );
});
