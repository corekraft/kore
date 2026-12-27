import assert from "node:assert/strict";
import { test } from "vitest";
import {
  CACHE_DIR,
  DEPLOYMENT,
  DIGEST,
  IMAGE,
  IMAGE_BY_DIGEST,
  INSTALL_FILE,
  INSTALL_FLAG,
  INSTALL_GUARD,
  INSTALL_NAME,
  KINDS,
  MANIFEST,
  NAMESPACE,
  PINNED_COPY,
  REMOVE_FLAG,
  SHA256,
  UNDO_FILE,
  UNDO_NAME,
  URL,
  commandOf,
  conditionsOf,
  findByCommand,
  readDefaults,
  readTasks,
  assertInOrder,
  assertUndoIsOneGuardedFile,
  resolved,
  whole,
  type Task,
} from "./vps-agent-runner-spike-agent-sandbox-support.js";
import {
  MAIN_TASKS_FILE,
  turnedOffByDefaults,
} from "./vps-agent-runner-spike-kata-support.js";

const FRESH_HOST_GUARD =
  "not (ansible_check_mode and spike_agent_sandbox_cache_dir.changed)";

test("the install is one included file, and every task in it runs only when agent_runner_spike_agent_sandbox is true, and a run with the defaults runs no Agent Sandbox task", async () => {
  const main = await readTasks(MAIN_TASKS_FILE);
  const includes = main.filter(
    (task) => task["ansible.builtin.include_tasks"] === INSTALL_NAME,
  );
  assert.equal(
    includes.length,
    1,
    `${MAIN_TASKS_FILE} needs exactly one task that runs ansible.builtin.include_tasks on ${INSTALL_NAME}`,
  );
  assert.deepEqual(conditionsOf(includes[0] as Task), [INSTALL_GUARD]);
  const defaults = await readDefaults();
  assert.equal(
    defaults[INSTALL_FLAG],
    false,
    `${INSTALL_FLAG} must default to false`,
  );
  assert.equal(
    defaults[REMOVE_FLAG],
    false,
    `${REMOVE_FLAG} must default to false`,
  );
  const tasks = await readTasks(INSTALL_FILE);
  assert.ok(tasks.length > 0, `${INSTALL_FILE} holds no task`);
  for (const task of tasks) {
    assert.ok(
      conditionsOf(task).includes(INSTALL_GUARD),
      `task "${task.name}" needs the condition ${INSTALL_GUARD}, so a run without the flag never reaches it`,
    );
    assert.ok(
      conditionsOf(task).some((item) => turnedOffByDefaults(item, defaults)),
      `task "${task.name}" can run with the defaults; give it the condition ${INSTALL_GUARD}`,
    );
  }
});

test("the manifest downloads with the pinned sha256, and the controller image of the applied copy is the pinned digest", async () => {
  const defaults = await readDefaults();
  const tasks = await readTasks(INSTALL_FILE);
  const download = tasks.find((task) => task["ansible.builtin.get_url"]);
  assert.ok(download, `${INSTALL_FILE} needs one get_url task`);
  const get = download["ansible.builtin.get_url"];
  assert.equal(await resolved(get?.url), URL);
  assert.equal(await resolved(get?.checksum), `sha256:${SHA256}`);
  assert.equal(await resolved(get?.dest), MANIFEST);
  assert.equal(
    defaults["agent_runner_spike_agent_sandbox_cache_dir"],
    CACHE_DIR,
  );
  assert.equal(defaults["agent_runner_spike_agent_sandbox_image"], IMAGE);
  assert.equal(
    defaults["agent_runner_spike_agent_sandbox_image_digest"],
    IMAGE_BY_DIGEST,
  );
  assert.ok(!IMAGE_BY_DIGEST.includes(":v"), "the digest form carries no tag");
  assert.ok(IMAGE_BY_DIGEST.endsWith(DIGEST));
  const folder = tasks.find(
    (task) => task["ansible.builtin.file"]?.state === "directory",
  );
  assert.equal(
    await resolved(folder?.["ansible.builtin.file"]?.path),
    CACHE_DIR,
  );
  assert.equal(folder?.register, "spike_agent_sandbox_cache_dir");
  assert.ok(
    conditionsOf(download).includes(FRESH_HOST_GUARD),
    `task "${download.name}" needs the condition ${FRESH_HOST_GUARD}, so a check-mode run on a fresh host skips it while the folder is absent`,
  );
  const copy = tasks.find(
    (task) => task["ansible.builtin.copy"]?.dest !== undefined,
  );
  assert.ok(
    copy,
    `${INSTALL_FILE} needs one copy task that writes the pinned copy`,
  );
  assert.equal(await resolved(copy["ansible.builtin.copy"]?.dest), PINNED_COPY);
  const content = copy["ansible.builtin.copy"]?.content ?? "";
  assert.ok(
    content.includes("agent_runner_spike_agent_sandbox_image_digest") &&
      content.includes("agent_runner_spike_agent_sandbox_image,"),
    `task "${copy.name}" must replace agent_runner_spike_agent_sandbox_image by agent_runner_spike_agent_sandbox_image_digest in the text of the manifest`,
  );
  const check = tasks.find((task) =>
    whole(task["ansible.builtin.assert"] ?? {}).includes("== 1"),
  );
  assert.ok(
    check,
    `${INSTALL_FILE} needs an assert that the image line occurs == 1 time`,
  );
  const message = check["ansible.builtin.assert"]?.fail_msg ?? "";
  assert.ok(
    message.includes("exactly once") &&
      message.includes("agent_runner_spike_agent_sandbox_image") &&
      message.length > 80,
    `task "${check.name}" needs a fail_msg that says the image line must occur exactly once and names the variable to fix`,
  );
  assertInOrder(tasks, [download, check, copy]);
  assert.ok(
    !tasks.some((task) => commandOf(task).includes(IMAGE)),
    "no command may name the tagged image",
  );
});

test("the diff is read-only and runs in check mode, and the apply and the wait for the Deployment follow it", async () => {
  const tasks = await readTasks(INSTALL_FILE);
  const diff = findByCommand(tasks, "kubectl diff");
  const apply = findByCommand(tasks, "kubectl apply");
  const wait = findByCommand(tasks, "kubectl -n " + NAMESPACE + " wait");
  assert.equal(
    await resolved(commandOf(diff)),
    `k3s kubectl diff -f ${PINNED_COPY}`,
  );
  assert.equal(
    await resolved(commandOf(apply)),
    `k3s kubectl apply -f ${PINNED_COPY}`,
  );
  assert.equal(
    diff.check_mode,
    false,
    `task "${diff.name}" needs check_mode: false`,
  );
  assert.ok(
    whole(diff).includes("rc == 1") && whole(diff).includes("not found"),
    `task "${diff.name}" must treat rc 1 as a difference, not a failure, and must tolerate the missing namespace of a fresh cluster`,
  );
  assert.equal(
    apply.check_mode,
    undefined,
    `task "${apply.name}" must not set check_mode, so a check-mode run applies nothing`,
  );
  const waitCommand = commandOf(wait);
  assert.ok(waitCommand.includes("--for=condition=Available"));
  assert.ok(waitCommand.includes(`deployment/${DEPLOYMENT}`));
  assert.ok(
    (wait.retries ?? 0) > 0 &&
      wait.until !== undefined &&
      (wait.delay ?? 0) > 0,
  );
  assert.equal(wait.changed_when, false);
  assert.equal(
    wait.check_mode,
    undefined,
    "a check-mode run on a fresh cluster has no Deployment to wait for",
  );
  assertInOrder(tasks, [diff, apply, wait]);
  for (const task of tasks.filter((item) =>
    commandOf(item).includes("kubectl"),
  )) {
    const removesOldClusterRights = commandOf(task).includes(
      " delete {{ '--dry-run=server' if ansible_check_mode else '' }} clusterrole/",
    );
    assert.ok(
      !commandOf(task).includes(MANIFEST) &&
        !/ --all/.test(commandOf(task)) &&
        (removesOldClusterRights || !/ delete /.test(commandOf(task))),
      `task "${task.name}" must read only the pinned copy and must delete nothing but the old cluster-wide rights`,
    );
  }
});

test("the undo fails while a Sandbox, SandboxClaim or SandboxWarmPool exists, deletes the objects of the manifest and removes the cache folder", async () => {
  await assertUndoIsOneGuardedFile();
  const tasks = await readTasks(UNDO_FILE);
  const read = findByCommand(tasks, "get " + KINDS[0]);
  for (const kind of KINDS) {
    assert.ok(commandOf(read).includes(kind), `the read must list ${kind}`);
  }
  assert.ok(commandOf(read).includes("-A"));
  assert.equal(read.check_mode, false);
  assert.equal(read.changed_when, false);
  assert.ok(
    whole(read).includes("resource type"),
    `task "${read.name}" must tolerate the CRDs that a first removal already deleted: the server says it has no resource type`,
  );
  const guard = tasks.find((task) =>
    whole(task["ansible.builtin.assert"] ?? {}).includes(`${read.register}`),
  );
  assert.ok(guard, `${UNDO_FILE} needs an assert on ${read.register}`);
  const message = guard["ansible.builtin.assert"]?.fail_msg ?? "";
  assert.ok(
    ["Sandbox", "SandboxClaim", "SandboxWarmPool", "k3s kubectl delete"].every(
      (word) => message.includes(word),
    ),
    `task "${guard.name}" needs a fail_msg that names the three kinds and says to delete the objects`,
  );
  const remove = findByCommand(tasks, "kubectl delete -f");
  assert.equal(
    await resolved(commandOf(remove)),
    `k3s kubectl delete -f ${PINNED_COPY} --ignore-not-found`,
  );
  const folder = tasks.find(
    (task) => task["ansible.builtin.file"]?.state === "absent",
  );
  assert.equal(
    await resolved(folder?.["ansible.builtin.file"]?.path),
    CACHE_DIR,
  );
  assertInOrder(tasks, [read, guard, remove, folder]);
  assert.ok(
    !tasks.some(
      (task) =>
        /namespace|--all|crd/i.test(commandOf(task)) &&
        commandOf(task).includes("delete"),
    ),
    "the undo deletes the objects of the manifest only, never a namespace or all objects",
  );
  assert.ok(
    whole(tasks).includes(NAMESPACE) &&
      whole(tasks).includes("/usr/local/bin/k3s"),
    "the undo must check the k3s binary, and refuse to leave the namespace behind when the copy is gone",
  );
});

test("the role refuses to install and remove in one run, with a message that names the fix", async () => {
  const main = await readTasks(MAIN_TASKS_FILE);
  const refusal = main.find((task) =>
    whole(task["ansible.builtin.assert"] ?? {}).includes(REMOVE_FLAG),
  );
  assert.ok(
    refusal,
    `${MAIN_TASKS_FILE} needs one assert task on ${REMOVE_FLAG}`,
  );
  assert.ok(
    whole(refusal["ansible.builtin.assert"]?.that).includes(
      `not (${INSTALL_FLAG} | bool)`,
    ),
  );
  const message = refusal["ansible.builtin.assert"]?.fail_msg ?? "";
  assert.ok(
    message.includes(`${INSTALL_FLAG} to false`) &&
      message.includes(`${REMOVE_FLAG} to false`),
    "the message must name both flags and say which one to set to false",
  );
  assert.deepEqual(conditionsOf(refusal), [`${REMOVE_FLAG} | bool`]);
  const first = main.findIndex(
    (task) =>
      task["ansible.builtin.include_tasks"] === INSTALL_NAME ||
      task["ansible.builtin.include_tasks"] === UNDO_NAME,
  );
  assert.ok(
    main.indexOf(refusal) < first,
    "the refusal must come before both includes",
  );
});
