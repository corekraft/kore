import assert from "node:assert/strict";
import { test } from "vitest";
import {
  ACCESS_TEMPLATE,
  NAMESPACE_TEMPLATE,
  POLICY_TEMPLATE,
  PRIVILEGED_LABEL,
  pickObject,
  readObjects,
} from "./vps-agent-runner-spike-kata-privileged-support.js";
import {
  ROLE,
  readDefaults,
  readText,
  roleFiles,
} from "./vps-agent-runner-spike-kata-support.js";

test("only the privileged namespace of the role carries the label privileged, and the baseline namespace keeps baseline", async () => {
  const defaults = await readDefaults();
  const namespaces: {
    file: string;
    name: string;
    label: string | undefined;
  }[] = [];
  for (const file of await roleFiles()) {
    if (!file.endsWith(".j2") || !file.includes(`${ROLE}/templates/`)) {
      continue;
    }
    const relative = file.slice(file.indexOf(ROLE));
    if (!(await readText(relative)).includes("kind: Namespace")) {
      continue;
    }
    for (const object of await readObjects(relative)) {
      if (object.kind === "Namespace") {
        namespaces.push({
          file: relative,
          name: object.metadata.name,
          label: object.metadata.labels?.[PRIVILEGED_LABEL],
        });
      }
    }
  }
  const privileged = namespaces.filter((item) => item.label === "privileged");
  assert.deepEqual(
    privileged.map((item) => [item.file, item.name]),
    [
      [
        NAMESPACE_TEMPLATE,
        defaults["agent_runner_spike_kata_privileged_namespace"],
      ],
    ],
  );
  const baseline = namespaces.find((item) => item.file === ACCESS_TEMPLATE);
  assert.equal(baseline?.label, "baseline");
});

test("the ServiceAccount spike is namespaced admin in the privileged namespace only, and the templates grant no cluster right", async () => {
  const defaults = await readDefaults();
  const objects = await readObjects(NAMESPACE_TEMPLATE);
  assert.deepEqual(
    objects.map((object) => object.kind).sort(),
    ["Namespace", "RoleBinding"],
    `${NAMESPACE_TEMPLATE} holds the namespace and one RoleBinding, and no ClusterRole, ClusterRoleBinding or ServiceAccount`,
  );
  const binding = pickObject(objects, "RoleBinding", NAMESPACE_TEMPLATE);
  assert.equal(
    binding.metadata.namespace,
    defaults["agent_runner_spike_kata_privileged_namespace"],
  );
  assert.deepEqual(binding.roleRef, {
    apiGroup: "rbac.authorization.k8s.io",
    kind: "ClusterRole",
    name: "admin",
  });
  assert.deepEqual(binding.subjects, [
    {
      kind: "ServiceAccount",
      name: "spike",
      namespace: defaults["agent_runner_spike_namespace"],
    },
  ]);
  for (const object of await readObjects(POLICY_TEMPLATE)) {
    assert.ok(
      !object.kind.startsWith("Cluster"),
      `${object.kind} is a cluster-wide right; the spike gets none in this change`,
    );
  }
});
