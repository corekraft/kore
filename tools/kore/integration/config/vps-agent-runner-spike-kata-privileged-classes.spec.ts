import assert from "node:assert/strict";
import { test } from "vitest";
import {
  CLASSES_VARIABLE,
  POLICY_KIND,
  POLICY_TEMPLATE,
  admitsRuntimeClass,
  allowedRuntimeClasses,
  pickObject,
  readObjects,
  validationOf,
  type KubeObject,
} from "./vps-agent-runner-spike-kata-privileged-support.js";
import { readDefaults } from "./vps-agent-runner-spike-kata-support.js";

const DEFAULT_CLASSES = ["kata-qemu-runtime-rs", "kata-dragonball"];
const REFUSED_CLASSES = [
  undefined,
  "",
  "runc",
  "gvisor",
  "runsc",
  "smolvm",
  "kata-*",
  "kata",
  "kata-dragonball-extra",
  "kata-dragonbal",
  "Kata-Dragonball",
  " kata-dragonball",
  "kata-clh",
];

async function policy(
  overrides: Record<string, unknown> = {},
): Promise<KubeObject> {
  return pickObject(
    await readObjects(POLICY_TEMPLATE, overrides),
    POLICY_KIND,
    POLICY_TEMPLATE,
  );
}

async function classExpression(
  overrides: Record<string, unknown> = {},
): Promise<string> {
  return validationOf(await policy(overrides), "runtimeClassName").expression;
}

test("the default list holds exactly kata-qemu-runtime-rs and kata-dragonball, each a plain name", async () => {
  const defaults = await readDefaults();
  assert.deepEqual(defaults[CLASSES_VARIABLE], DEFAULT_CLASSES);
  for (const name of DEFAULT_CLASSES) {
    assert.match(name, /^[a-z][a-z0-9-]*$/, `${name} must be a plain name`);
  }
});

test("the rendered policy accepts the two names of the default list and no other name", async () => {
  const expression = await classExpression();
  assert.deepEqual(allowedRuntimeClasses(expression), DEFAULT_CLASSES);
  for (const name of DEFAULT_CLASSES) {
    assert.equal(admitsRuntimeClass(expression, name), true, `${name} passes`);
  }
  for (const name of REFUSED_CLASSES) {
    assert.equal(
      admitsRuntimeClass(expression, name),
      false,
      `${JSON.stringify(name)} must be refused`,
    );
  }
});

test("a changed list changes the expression, and the expression follows the list in full", async () => {
  const before = await classExpression();
  const after = await classExpression({
    [CLASSES_VARIABLE]: ["kata-qemu-runtime-rs", "kata-dragonball", "kata-clh"],
  });
  assert.notEqual(after, before);
  assert.equal(admitsRuntimeClass(after, "kata-clh"), true);
  assert.equal(admitsRuntimeClass(before, "kata-clh"), false);
});

test("the list narrowed back to kata-qemu-runtime-rs makes the expression accept only that name", async () => {
  const expression = await classExpression({
    [CLASSES_VARIABLE]: ["kata-qemu-runtime-rs"],
  });
  assert.deepEqual(allowedRuntimeClasses(expression), ["kata-qemu-runtime-rs"]);
  assert.equal(admitsRuntimeClass(expression, "kata-qemu-runtime-rs"), true);
  assert.equal(admitsRuntimeClass(expression, "kata-dragonball"), false);
  assert.equal(admitsRuntimeClass(expression, undefined), false);
});

test("the expression has no || branch, no wildcard, no startsWith and no pattern match", async () => {
  const expression = await classExpression();
  for (const forbidden of [
    "||",
    "*",
    "startsWith",
    "endsWith",
    "matches(",
    "contains(",
    "!=",
  ]) {
    assert.ok(
      !expression.includes(forbidden),
      `the expression must not hold ${forbidden}, and it is ${expression}`,
    );
  }
  assert.ok(
    expression.startsWith("has(object.spec.runtimeClassName) && "),
    "the expression must read the field only after has(), so a pod without a RuntimeClass is denied",
  );
});

test("the message names every class of the list and says what to do, and it follows a changed list", async () => {
  const message = validationOf(await policy(), "runtimeClassName").message;
  for (const name of DEFAULT_CLASSES) {
    assert.ok((message ?? "").includes(name), `the message names ${name}`);
  }
  assert.ok((message ?? "").includes("create the pod again"));
  const narrowed = validationOf(
    await policy({ [CLASSES_VARIABLE]: ["kata-qemu-runtime-rs"] }),
    "runtimeClassName",
  ).message;
  assert.ok((narrowed ?? "").includes("kata-qemu-runtime-rs"));
  assert.ok(
    !(narrowed ?? "").includes("kata-dragonball"),
    "a narrowed list must not leave the removed name in the message",
  );
});

test("the other five validations are unchanged, in order, with their messages", async () => {
  const validations = (await policy()).spec?.validations ?? [];
  assert.equal(validations.length, 6);
  assert.deepEqual(
    validations.slice(1).map((validation) => validation.expression),
    [
      "!has(object.spec.volumes) || object.spec.volumes.all(volume, has(volume.emptyDir) || has(volume.configMap) || has(volume.secret) || has(volume.projected) || has(volume.downwardAPI))",
      "!has(object.spec.hostNetwork) || !object.spec.hostNetwork",
      "!has(object.spec.hostPID) || !object.spec.hostPID",
      "!has(object.spec.hostIPC) || !object.spec.hostIPC",
      "!has(object.spec.ephemeralContainers) || size(object.spec.ephemeralContainers) == 0",
    ],
  );
  assert.deepEqual(
    validations.slice(1).map((validation) => validation.message),
    [
      "A pod in this namespace may have only volumes of the types emptyDir, configMap, secret, projected and downwardAPI, because Kata shares a host folder, a hostPath or a persistentVolumeClaim, into the guest. Remove each other volume from the pod spec.",
      "A pod in this namespace may not set hostNetwork. Remove hostNetwork from the pod spec.",
      "A pod in this namespace may not set hostPID. Remove hostPID from the pod spec.",
      "A pod in this namespace may not set hostIPC. Remove hostIPC from the pod spec.",
      "A pod in this namespace may have no ephemeral container. Delete the pod and create it again without one.",
    ],
  );
});
