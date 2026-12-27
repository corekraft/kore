import assert from "node:assert/strict";
import { test } from "vitest";
import {
  DEPLOYMENT,
  IMAGE,
  INSTALL_FILE,
  INSTALL_GUARD,
  NAMESPACE,
  NAMESPACES_VARIABLE,
  PATCH_COPY,
  PATCH_FILE,
  PATCH_NAME,
  URL,
  DEPLOYMENT_FIXTURE,
  applyContainerPatch,
  readPinnedDeployment,
  readWatchPatch,
  applyJsonPatch,
  assertInOrder,
  commandOf,
  conditionsOf,
  findByCommand,
  readDefaults,
  readPatch,
  readTasks,
  resolved,
  sandboxNamespaces,
  whole,
} from "./vps-agent-runner-spike-agent-sandbox-support.js";

async function patchedPod() {
  return applyJsonPatch(await readPinnedDeployment(), await readPatch()).spec
    .template.spec;
}

test("no container of the patched controller Deployment runs as root or can raise its privileges", async () => {
  const pod = await patchedPod();
  assert.ok(pod.containers.length > 0);
  assert.equal(pod.securityContext?.["runAsNonRoot"], true);
  for (const container of pod.containers) {
    const context = container.securityContext ?? {};
    const where = `container ${container.name} in ${PATCH_FILE}`;
    assert.equal(context["runAsNonRoot"], true, `${where} needs runAsNonRoot`);
    assert.equal(context["allowPrivilegeEscalation"], false, where);
    assert.equal(context["readOnlyRootFilesystem"], true, where);
    assert.deepEqual(context["capabilities"], { drop: ["ALL"] }, where);
    assert.deepEqual(context["seccompProfile"], { type: "RuntimeDefault" });
    assert.notEqual(context["privileged"], true, where);
    assert.notEqual(context["runAsUser"], 0, `${where} must not name user 0`);
  }
});
test("the patch leaves the pinned image, the arguments and the ports of the controller as the manifest has them", async () => {
  const pod = await patchedPod();
  const pinned = (await readPinnedDeployment()).spec.template.spec
    .containers[0];
  assert.equal(pod.containers[0]?.image, IMAGE);
  assert.deepEqual(pod.containers[0]?.args, pinned?.args);
  assert.deepEqual(pod.containers[0]?.ports, pinned?.ports);
  for (const operation of await readPatch()) {
    assert.ok(
      !/\/(image|args|ports|volumes|volumeMounts)(\/|$)/.test(operation.path),
      `the patch operation on ${operation.path} must not touch what the pinned manifest owns, because the next apply would undo it`,
    );
  }
});
test("a second run of the patch changes nothing, because it only adds objects by key and appends to no list", async () => {
  const once = applyJsonPatch(await readPinnedDeployment(), await readPatch());
  const twice = applyJsonPatch(once, await readPatch());
  assert.deepEqual(twice, once);
  for (const operation of await readPatch()) {
    assert.ok(
      !operation.path.endsWith("/-"),
      `the patch operation on ${operation.path} appends to a list and adds one more entry on each run; name the entry by its index instead`,
    );
  }
});
test("the patch task reads the copy of the patch file, patches only the controller Deployment, and runs after the apply and before the wait", async () => {
  const tasks = await readTasks(INSTALL_FILE);
  const copy = tasks.find(
    (task) => task["ansible.builtin.copy"]?.src === PATCH_NAME,
  );
  assert.ok(
    copy,
    `${INSTALL_FILE} needs a copy task with src ${PATCH_NAME}, so that the nonprod install reuses the same file`,
  );
  const patch = findByCommand(tasks, "--patch-file");
  const command = (await resolved(commandOf(patch))) ?? "";
  assert.ok(command.includes("--type=json"), command);
  assert.ok(command.includes(`--patch-file ${PATCH_COPY}`), command);
  assert.ok(command.includes(`-n ${NAMESPACE}`), command);
  assert.ok(command.includes(`deployment/${DEPLOYMENT}`), command);
  assert.ok(!/ -A | --all/.test(command), "patch no object but the one");
  assert.ok(
    whole(patch).includes("no change"),
    `task "${patch.name}" must count a patch that reports no change as not changed, so that a second run shows none`,
  );
  const apply = findByCommand(tasks, "kubectl apply -f");
  const wait = findByCommand(tasks, "kubectl -n " + NAMESPACE + " wait");
  assertInOrder(tasks, [apply, copy, patch, wait]);
  assert.ok(conditionsOf(patch).includes(INSTALL_GUARD));
});

test("a check-mode run asks the server for a dry run of the patch and changes nothing", async () => {
  const tasks = await readTasks(INSTALL_FILE);
  const patch = findByCommand(tasks, "--patch-file");
  assert.equal(patch.check_mode, false);
  assert.ok(
    commandOf(patch).includes("--dry-run=server") &&
      commandOf(patch).includes("ansible_check_mode"),
    `task "${patch.name}" must add --dry-run=server when ansible_check_mode is true, so that a check-mode run shows the patch as a change and writes nothing`,
  );
  const tolerated = whole(patch.failed_when);
  assert.ok(
    tolerated.includes("ansible_check_mode") &&
      tolerated.includes("not found") &&
      tolerated.includes("no such file"),
    `task "${patch.name}" must tolerate only a missing Deployment, binary or patch file in a check-mode run on a fresh cluster, and fail on any other kubectl error`,
  );
  for (const task of tasks.filter((item) =>
    commandOf(item).includes("patch deployment/"),
  )) {
    assert.ok(
      whole(task.failed_when).includes("not found"),
      `task "${task.name}" must not ignore each error in a check-mode run`,
    );
  }
});

test("the controller watches only the sandbox namespaces, and the list of namespaces is never empty or the whole cluster", async () => {
  const tasks = await readTasks(INSTALL_FILE);
  const watch = findByCommand(tasks, "WATCH_NAMESPACE");
  assert.ok(commandOf(watch).includes(NAMESPACES_VARIABLE));
  assert.ok(commandOf(watch).includes("join(',')"));
  const namespaces = await sandboxNamespaces();
  assert.ok(namespaces.length > 0);
  assert.ok(!namespaces.includes("*") && !namespaces.includes(""));
  assert.ok(!namespaces.includes(NAMESPACE));
  const defaults = await readDefaults();
  assert.ok(Array.isArray(defaults[NAMESPACES_VARIABLE]));
});

test("the watch patch names the controller container, keeps every other env entry of the real manifest, and a second run changes nothing", async () => {
  const deployment = await readPinnedDeployment();
  const container = deployment.spec.template.spec.containers[0];
  assert.equal(container?.name, DEPLOYMENT);
  const patch = await readWatchPatch();
  assert.equal(patch.name, DEPLOYMENT);
  const foreign = { name: "POD_NAMESPACE", value: NAMESPACE };
  const own = (container as { env?: unknown[] }).env ?? [];
  const withForeign = structuredClone(deployment);
  (withForeign.spec.template.spec.containers[0] as { env?: unknown[] }).env = [
    ...own,
    foreign,
  ];
  const once = applyContainerPatch(withForeign, patch);
  const env = (once.spec.template.spec.containers[0] as { env?: unknown[] })
    .env;
  assert.deepEqual(env, [...own, foreign, ...patch.env]);
  assert.deepEqual(applyContainerPatch(once, patch), once);
  const fresh = applyContainerPatch(deployment, patch);
  assert.deepEqual(
    (fresh.spec.template.spec.containers[0] as { env?: unknown[] }).env,
    [...own, ...patch.env],
  );
});
test("both patches refuse a Deployment whose controller container has another name, so that no other container gets the settings", async () => {
  const renamed = structuredClone(await readPinnedDeployment());
  (renamed.spec.template.spec.containers[0] as { name: string }).name = "other";
  assert.throws(
    () => applyContainerPatch(renamed, { name: DEPLOYMENT, env: [] }),
    /no container named agent-sandbox-controller/,
  );
  const operations = await readPatch();
  assert.throws(() => applyJsonPatch(renamed, operations), /fails/);
});

test("the fixture is the Deployment of the pinned manifest, so a bump of the pin fails until the fixture is refreshed", async () => {
  const defaults = await readDefaults();
  const container = (await readPinnedDeployment()).spec.template.spec
    .containers[0];
  assert.equal(
    container?.image,
    defaults["agent_runner_spike_agent_sandbox_image"],
    `${DEPLOYMENT_FIXTURE} holds the image ${container?.image}, and the role pins ${String(defaults["agent_runner_spike_agent_sandbox_image"])}: refresh the fixture from the new manifest. Copy the Deployment document of ${URL} into the fixture, byte for byte, and name the new version in the file name.`,
  );
});
