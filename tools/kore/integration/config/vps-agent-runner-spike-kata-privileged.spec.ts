import assert from "node:assert/strict";
import { test } from "vitest";
import {
  ALLOWED_VOLUME_TYPES,
  APPLY_FILE,
  APPLY_NAME,
  BINDING_KIND,
  NAME_LABEL,
  POLICY_KIND,
  POLICY_TEMPLATE,
  PRIV_FLAG,
  PRIV_GUARD,
  RUNTIME_CLASS,
  admitsVolumes,
  allowedVolumeFields,
  pickObject,
  readObjects,
  validationOf,
} from "./vps-agent-runner-spike-kata-privileged-support.js";
import {
  MAIN_TASKS_FILE,
  conditionsOf,
  readDefaults,
  readList,
  turnedOffByDefaults,
} from "./vps-agent-runner-spike-kata-support.js";

async function policy() {
  return pickObject(
    await readObjects(POLICY_TEMPLATE),
    POLICY_KIND,
    POLICY_TEMPLATE,
  );
}

test("the flag defaults to false, and the role names the namespace and the policy in variables", async () => {
  const defaults = await readDefaults();
  assert.equal(
    defaults[PRIV_FLAG],
    false,
    `${PRIV_FLAG} must default to false`,
  );
  const namespace = defaults["agent_runner_spike_kata_privileged_namespace"];
  assert.equal(typeof namespace, "string");
  assert.notEqual(
    namespace,
    defaults["agent_runner_spike_namespace"],
    "the privileged namespace must differ from the baseline namespace of the spike",
  );
  assert.equal(
    typeof defaults["agent_runner_spike_kata_privileged_policy"],
    "string",
  );
});

test("the privileged tasks are one included file, and every task in it runs only when the flag is true", async () => {
  const main = await readList(MAIN_TASKS_FILE);
  const include = main.find(
    (task) => task["ansible.builtin.include_tasks"] === APPLY_NAME,
  );
  assert.ok(
    include,
    `${MAIN_TASKS_FILE} needs one task that runs ansible.builtin.include_tasks on ${APPLY_NAME}`,
  );
  assert.deepEqual(conditionsOf(include), [PRIV_GUARD]);
  const tasks = await readList(APPLY_FILE);
  assert.ok(tasks.length > 0, `${APPLY_FILE} holds no task`);
  const defaults = await readDefaults();
  for (const task of tasks) {
    assert.ok(
      conditionsOf(task).includes(PRIV_GUARD),
      `task "${task.name}" needs the condition ${PRIV_GUARD}, so a run without the flag never reaches it`,
    );
    assert.ok(
      conditionsOf(task).some((condition) =>
        turnedOffByDefaults(condition, defaults),
      ),
      `task "${task.name}" can run with the defaults`,
    );
  }
});

test("the policy refuses a pod without runtimeClassName kata-qemu-runtime-rs, and reads the field only after has()", async () => {
  const validation = validationOf(await policy(), "runtimeClassName");
  assert.ok(
    validation.expression.includes("has(object.spec.runtimeClassName)"),
  );
  assert.ok(validation.expression.includes(`== '${RUNTIME_CLASS}'`));
  assert.ok((validation.message ?? "").includes(RUNTIME_CLASS));
});

test("the policy admits only the volume types of an allowlist, and names them in its message", async () => {
  const validation = validationOf(await policy(), "object.spec.volumes");
  assert.deepEqual(
    allowedVolumeFields(validation.expression).sort(),
    [...ALLOWED_VOLUME_TYPES].sort(),
    "the allowlist is exactly emptyDir, configMap, secret, projected and downwardAPI",
  );
  for (const type of ALLOWED_VOLUME_TYPES) {
    assert.ok((validation.message ?? "").includes(type));
  }
});

test("the volume expression admits a pod with no volume and each allowed type, as it is written in the template", async () => {
  const { expression } = validationOf(await policy(), "object.spec.volumes");
  assert.equal(admitsVolumes(expression, undefined), true);
  assert.equal(admitsVolumes(expression, []), true);
  for (const type of ALLOWED_VOLUME_TYPES) {
    assert.equal(
      admitsVolumes(expression, [{ name: "v", [type]: {} }]),
      true,
      `a ${type} volume must pass`,
    );
  }
});

test("the volume expression refuses hostPath, persistentVolumeClaim and every other type, also beside an allowed volume", async () => {
  const { expression } = validationOf(await policy(), "object.spec.volumes");
  const refused = [
    { hostPath: { path: "/" } },
    { persistentVolumeClaim: { claimName: "data" } },
    { csi: { driver: "driver" } },
    { nfs: { server: "server", path: "/" } },
    { iscsi: { targetPortal: "portal" } },
    { ephemeral: { volumeClaimTemplate: {} } },
  ];
  for (const volume of refused) {
    const type = Object.keys(volume)[0];
    assert.equal(
      admitsVolumes(expression, [{ name: "v", ...volume }]),
      false,
      `a ${type} volume must be refused`,
    );
    assert.equal(
      admitsVolumes(expression, [
        { name: "a", emptyDir: {} },
        { name: "v", ...volume },
      ]),
      false,
      `a ${type} volume must be refused beside an emptyDir volume`,
    );
  }
});

test("the policy refuses hostNetwork, hostPID and hostIPC each in a validation of its own, and reads each field only after has()", async () => {
  for (const field of ["hostNetwork", "hostPID", "hostIPC"]) {
    const validation = validationOf(await policy(), `object.spec.${field}`);
    assert.ok(
      validation.expression.includes(`has(object.spec.${field})`),
      `the expression for ${field} must read it only after has()`,
    );
    assert.ok(
      validation.expression.startsWith(`!has(object.spec.${field}) ||`),
      `the expression for ${field} must allow a pod that omits it`,
    );
    assert.ok((validation.message ?? "").includes(field));
  }
});

test("the policy refuses an ephemeral container, so a pod cannot gain one through an update", async () => {
  const object = await policy();
  const validation = validationOf(object, "ephemeralContainers");
  assert.ok(
    validation.expression.includes("has(object.spec.ephemeralContainers)"),
  );
  assert.ok((validation.message ?? "").includes("ephemeral"));
  const rules = object.spec?.matchConstraints?.resourceRules ?? [];
  const resources = rules.flatMap((rule) => rule.resources ?? []);
  assert.ok(
    resources.includes("pods/ephemeralcontainers"),
    "the policy must match the subresource pods/ephemeralcontainers, which is the only way to add an ephemeral container to a running pod",
  );
});

test("the policy checks a pod at creation and at update, and a failure of the policy denies the pod", async () => {
  const object = await policy();
  assert.equal(object.spec?.failurePolicy, "Fail");
  const rules = object.spec?.matchConstraints?.resourceRules ?? [];
  assert.ok(rules.length > 0);
  for (const rule of rules) {
    assert.ok((rule.operations ?? []).includes("CREATE"));
    assert.ok((rule.operations ?? []).includes("UPDATE"));
  }
  assert.ok(rules.flatMap((rule) => rule.resources ?? []).includes("pods"));
  for (const validation of object.spec?.validations ?? []) {
    assert.ok(
      (validation.message ?? "").length > 30,
      `the validation ${validation.expression} needs a message that says what to change`,
    );
  }
});

test("the binding denies, names the policy, and selects only the privileged namespace", async () => {
  const defaults = await readDefaults();
  const objects = await readObjects(POLICY_TEMPLATE);
  const object = pickObject(objects, POLICY_KIND, POLICY_TEMPLATE);
  const binding = pickObject(objects, BINDING_KIND, POLICY_TEMPLATE);
  assert.deepEqual(binding.spec?.validationActions, ["Deny"]);
  assert.equal(binding.spec?.policyName, object.metadata.name);
  assert.equal(
    object.metadata.name,
    defaults["agent_runner_spike_kata_privileged_policy"],
  );
  assert.equal(binding.metadata.name, object.metadata.name);
  assert.deepEqual(
    binding.spec?.matchResources?.namespaceSelector?.matchLabels,
    {
      [NAME_LABEL]: defaults["agent_runner_spike_kata_privileged_namespace"],
    },
  );
  assert.equal(
    objects.length,
    2,
    `${POLICY_TEMPLATE} holds only the policy and its binding`,
  );
});
