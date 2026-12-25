import { expect, test } from "vitest";
import {
  rendered,
  roleKinds,
  upstream,
  workers,
  type Manifest,
  type Rule,
} from "./agent-substrate-upstream-render-support.js";

function rights(manifests: Manifest[]): string[] {
  return manifests
    .filter(({ kind }) => roleKinds.includes(kind))
    .flatMap(({ metadata, rules }) =>
      (rules ?? []).flatMap((rule) =>
        rule.apiGroups!.flatMap((group) =>
          rule.resources!.flatMap((resource) =>
            rule.verbs.map((verb) =>
              [
                metadata.name,
                group,
                resource,
                verb,
                (rule.resourceNames ?? []).join(),
              ].join(" "),
            ),
          ),
        ),
      ),
    );
}

async function workerRights(role: string): Promise<string[]> {
  const found = (await rendered("platform-substrate")).filter(
    ({ kind, metadata }) =>
      kind === "Role" &&
      metadata.name === role &&
      metadata.namespace === workers,
  );
  return rights(found).map((right) =>
    right.split(" ").slice(1).join(" ").trim(),
  );
}

export function grantedRightTests() {
  test("gives no ClusterRole a verb that writes", async () => {
    const verbs = (await rendered("platform-substrate"))
      .filter(({ kind }) => kind === "ClusterRole")
      .flatMap(({ rules }) => rules!.flatMap((rule) => rule.verbs));
    expect([...new Set(verbs)].sort()).toEqual(["get", "list", "watch"]);
  });

  test("grants no right that upstream does not grant to the role of the same name", async () => {
    const granted = rights(await upstream("platform-substrate"));
    const names = (right: string) => right.split(" ").slice(0, 4).join(" ");
    const installed = (await rendered("platform-substrate")).filter(
      ({ metadata }) => metadata.name !== "golden-digest",
    );
    expect(
      rights(installed).filter(
        (right) => !granted.map(names).includes(names(right)),
      ),
    ).toEqual([]);
  });

  test("names each resource and verb, and grants no exec, attach or port forward", async () => {
    const words = (await rendered("platform-substrate")).flatMap(({ rules }) =>
      (rules ?? []).flatMap((rule) => [
        ...rule.apiGroups!,
        ...rule.resources!,
        ...(rule.resourceNames ?? []),
        ...rule.verbs,
      ]),
    );
    expect(words.filter((word) => word.includes("*"))).toEqual([]);
    expect(
      words.filter((word) => /^pods\/(exec|attach|portforward)$/.test(word)),
    ).toEqual([]);
  });
}

export function workerRightTests() {
  test("lets atecontroller write only what it writes for a worker pool, in the worker namespace", async () => {
    expect(await workerRights("ate-controller")).toEqual(
      [
        " pods delete",
        " serviceaccounts create",
        " serviceaccounts patch ateworker",
        "apps deployments create",
        "apps deployments patch",
        "ate.dev workerpools/status update",
        "ate.dev workerpools/finalizers update",
        "events.k8s.io events create",
        "events.k8s.io events patch",
      ].map((right) => right.trim()),
    );
  });

  test("lets atelet write only its events, in the worker namespace", async () => {
    expect(await workerRights("atelet")).toEqual([
      "events.k8s.io events create",
      "events.k8s.io events patch",
    ]);
  });

  test("binds each role of the worker namespace to the ServiceAccount of its part", async () => {
    const bindings = (await rendered("platform-substrate")).filter(
      ({ kind, metadata }) =>
        kind === "RoleBinding" && metadata.namespace === workers,
    );
    expect(
      bindings.map(({ metadata, roleRef, subjects }) => ({
        name: metadata.name,
        role: `${roleRef!.kind}/${roleRef!.name}`,
        subjects,
      })),
    ).toEqual(
      ["ate-controller", "atelet"].map((name) => ({
        name,
        role: `Role/${name}`,
        subjects: [{ kind: "ServiceAccount", name, namespace: "ate-system" }],
      })),
    );
  });
}

export function sensitiveRightTests() {
  test("grants one sensitive right: the controller reads the one Secret of the interception CA", async () => {
    const sensitive = (rule: Rule) =>
      [
        ...(rule.apiGroups ?? []),
        ...(rule.resources ?? []),
        ...rule.verbs,
      ].includes("*") ||
      (rule.resources ?? []).some(
        (r) => r === "secrets" || r === "pods/exec",
      ) ||
      rule.verbs.some((v) => ["escalate", "bind", "impersonate"].includes(v));
    const granted = (await rendered("platform-substrate")).flatMap(
      ({ kind, metadata, rules }) =>
        (rules ?? [])
          .filter(sensitive)
          .map((rule) => ({ role: `${kind}/${metadata.name}`, ...rule })),
    );
    expect(granted).toEqual([
      {
        role: "Role/ate-controller",
        apiGroups: [""],
        resourceNames: ["egress-mitm-ca-pool"],
        resources: ["secrets"],
        verbs: ["get", "list", "watch"],
      },
    ]);
  });
}
