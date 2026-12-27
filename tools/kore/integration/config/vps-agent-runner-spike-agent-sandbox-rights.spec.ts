import assert from "node:assert/strict";
import { test } from "vitest";
import {
  DEPLOYMENT,
  INSTALL_FILE,
  KINDS,
  NAMESPACE,
  OLD_CLUSTER_RIGHTS,
  UNDO_FILE,
  assertInOrder,
  assertUndoIsOneGuardedFile,
  commandOf,
  findByCommand,
  readRights,
  readTasks,
  rightsTasks,
  sandboxNamespaces,
  whole,
} from "./vps-agent-runner-spike-agent-sandbox-support.js";

const REASONS: Record<string, string> = {
  pods: "the Sandbox controller creates, reads and deletes the pod of each Sandbox",
  services: "the Sandbox controller creates the service of each Sandbox",
  persistentvolumeclaims: "the Sandbox controller creates the claimed volumes",
  events: "the controllers report what they do as events",
  sandboxes: "the controller owns the Sandbox objects",
  "sandboxes/finalizers": "the controller holds a finalizer on each Sandbox",
  "sandboxes/status": "the controller writes the status of each Sandbox",
  sandboxclaims: "the claim controller owns the SandboxClaim objects",
  "sandboxclaims/finalizers": "the claim controller holds a finalizer",
  "sandboxclaims/status": "the claim controller writes the claim status",
  sandboxtemplates: "the template controller reads the templates",
  "sandboxtemplates/finalizers": "the template controller holds a finalizer",
  sandboxwarmpools: "the warm pool controller owns the pools",
  "sandboxwarmpools/finalizers": "the warm pool controller holds a finalizer",
  "sandboxwarmpools/status": "the warm pool controller writes the status",
  networkpolicies: "the template controller creates the network policies",
  leases: "the leader election of the controller keeps its lease",
};
const FORBIDDEN_VERBS = ["*", "escalate", "bind", "impersonate"];

test("the rights are Roles and RoleBindings only, so no ClusterRole of the controller is applied", async () => {
  const objects = await readRights();
  assert.ok(objects.length > 0, `${INSTALL_FILE} applies no rights`);
  for (const object of objects) {
    assert.ok(
      object.kind === "Role" || object.kind === "RoleBinding",
      `${object.kind} ${object.metadata.name} is cluster-wide or unknown; limit it to a Role or a RoleBinding of a sandbox namespace`,
    );
    assert.ok(
      object.metadata.namespace !== undefined,
      `${object.kind} ${object.metadata.name} needs a namespace`,
    );
  }
});

test("each sandbox namespace gets one Role and one RoleBinding to the controller service account, and the controller namespace gets only the lease and event rights", async () => {
  const objects = await readRights();
  for (const namespace of await sandboxNamespaces()) {
    const here = objects.filter((o) => o.metadata.namespace === namespace);
    assert.deepEqual(here.map((o) => o.kind).sort(), ["Role", "RoleBinding"]);
    const binding = here.find((o) => o.kind === "RoleBinding");
    assert.equal(binding?.roleRef?.kind, "Role");
    assert.deepEqual(binding?.subjects, [
      { kind: "ServiceAccount", name: DEPLOYMENT, namespace: NAMESPACE },
    ]);
    const role = here.find((o) => o.kind === "Role");
    const resources = (role?.rules ?? []).flatMap((rule) => rule.resources);
    assert.ok(
      !resources.includes("leases"),
      `the Role in ${namespace} must not hold leases: the leader election lives in ${NAMESPACE}`,
    );
  }
  const ownResources = objects
    .filter((o) => o.metadata.namespace === NAMESPACE && o.kind === "Role")
    .flatMap((o) => (o.rules ?? []).flatMap((rule) => rule.resources));
  assert.deepEqual([...new Set(ownResources)].sort(), ["events", "leases"]);
});

test("every rule names a resource with a reason, and none grants a wildcard, a privilege verb, secrets or nodes", async () => {
  for (const object of await readRights()) {
    for (const rule of object.rules ?? []) {
      for (const resource of rule.resources) {
        assert.ok(
          REASONS[resource] !== undefined,
          `${object.kind} ${object.metadata.name} grants ${resource}, and no reason names it; remove the rule, or add the resource with its reason to the list of this spec`,
        );
      }
      for (const verb of rule.verbs) {
        assert.ok(!FORBIDDEN_VERBS.includes(verb), `verb ${verb} is refused`);
      }
      assert.ok(!/secrets|nodes/.test(whole(rule)), whole(rule));
    }
  }
});

test("the pinned copy leaves out the cluster-wide rights of the manifest, so that a second apply cannot bring them back", async () => {
  const tasks = await readTasks(INSTALL_FILE);
  const copy = tasks.find((task) =>
    task["ansible.builtin.copy"]?.dest?.endsWith("-pinned.yaml"),
  );
  const content = copy?.["ansible.builtin.copy"]?.content ?? "";
  assert.ok(
    content.includes("reject") && content.includes("Cluster(Role|RoleBinding)"),
    "the copy task must drop the ClusterRole and ClusterRoleBinding documents of the manifest; otherwise each run gives the cluster-wide rights back",
  );
});

test("the rights apply once for each sandbox namespace, as a server dry run in check mode, after the namespaces are known to exist", async () => {
  const tasks = await readTasks(INSTALL_FILE);
  const [rights] = rightsTasks(tasks);
  assert.ok(rights, `${INSTALL_FILE} needs a task that applies the rights`);
  assert.equal(rights.check_mode, false);
  assert.ok(commandOf(rights).includes("ansible_check_mode"));
  assert.ok(commandOf(rights).includes("--dry-run=server"));
  assert.ok((rights as { loop?: unknown }).loop !== undefined);
  const guard = tasks.find((task) =>
    whole(task["ansible.builtin.assert"] ?? {}).includes("namespaces"),
  );
  assert.ok(guard, `${INSTALL_FILE} needs an assert on the sandbox namespaces`);
  const message = guard["ansible.builtin.assert"]?.fail_msg ?? "";
  assert.ok(
    message.includes("kubectl create namespace") && message.length > 80,
    "the message must name the command that creates the namespace",
  );
  assertInOrder(tasks, [guard, rights]);
});

test("the old ClusterRoles and ClusterRoleBindings go only after the controller runs on the namespace scope, and nothing else goes", async () => {
  const tasks = await readTasks(INSTALL_FILE);
  const wait = findByCommand(tasks, "kubectl -n " + NAMESPACE + " wait");
  const rollout = findByCommand(tasks, "rollout status");
  const remove = findByCommand(tasks, " delete ");
  const command = commandOf(remove);
  for (const name of OLD_CLUSTER_RIGHTS) {
    assert.ok(command.includes(name), `the delete must name ${name}`);
  }
  assert.ok(command.includes("--ignore-not-found"));
  assert.ok(!/ -A | --all|namespace /.test(command));
  assert.equal(remove.check_mode, false);
  assertInOrder(tasks, [rollout, wait, remove]);
});

test("the undo deletes the Roles and RoleBindings of the install and the old cluster rights, and never a namespace", async () => {
  await assertUndoIsOneGuardedFile();
  const tasks = await readTasks(UNDO_FILE);
  const roles = findByCommand(tasks, "delete role/");
  assert.ok(commandOf(roles).includes("--ignore-not-found"));
  assert.ok(commandOf(roles).includes(DEPLOYMENT));
  assert.ok((roles as { loop?: unknown }).loop !== undefined);
  const old = findByCommand(tasks, "delete clusterrole/");
  assert.ok(commandOf(old).includes("--ignore-not-found"));
  for (const name of OLD_CLUSTER_RIGHTS) {
    assert.ok(commandOf(old).includes(name.split("/")[1] as string));
  }
  const read = findByCommand(tasks, "get " + KINDS[0]);
  assertInOrder(tasks, [read, roles]);
  assert.ok(!tasks.some((t) => /delete (namespace|ns)/.test(commandOf(t))));
});

test("a check-mode run tolerates only a missing namespace, binary or file in the rights tasks, and fails on any other kubectl error", async () => {
  const tasks = await readTasks(INSTALL_FILE);
  const touched = tasks.filter(
    (task) =>
      commandOf(task).includes("get namespace") ||
      commandOf(task).includes(" delete ") ||
      rightsTasks([task]).length > 0,
  );
  assert.ok(touched.length >= 4);
  for (const task of touched) {
    const tolerated = whole(task.failed_when);
    assert.ok(
      tolerated.includes("ansible_check_mode") &&
        tolerated.includes("not found") &&
        tolerated.includes("no such file"),
      `task "${task.name}" must tolerate only a missing object, binary or file in a check-mode run, and fail on any other kubectl error`,
    );
  }
});
