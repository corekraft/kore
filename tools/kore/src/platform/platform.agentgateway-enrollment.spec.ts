import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { cluster, local } from "./agentgateway-fixtures.js";
import { enrollPlatformNamespaces } from "./enrollment.js";

const overlays = new Map<boolean, ReturnType<typeof local>>();
function overlayOf(on: boolean): ReturnType<typeof local> {
  let repository = overlays.get(on);
  if (repository === undefined) {
    repository = local(on);
    overlays.set(on, repository);
  }
  return repository;
}

const loaded = new Map<string, ReturnType<typeof loadRepository>>();
function repositoryNamed(name: string): ReturnType<typeof loadRepository> {
  let repository = loaded.get(name);
  if (repository === undefined) {
    repository = loadRepository(name);
    loaded.set(name, repository);
  }
  return repository;
}

async function applied(
  on: boolean,
  mode: "enforce" | "audit",
): Promise<string[]> {
  const repository = await overlayOf(on);
  repository.environment.imageInventory = mode;
  const { runner: base } = cluster(repository, true);
  const labelled: string[] = [];
  const runner: Runner = {
    async run(command, args, options) {
      if (command === "helm") {
        return base.run(command, args, options);
      }
      if (args.includes("namespaces")) {
        const items = repository.catalog.components.map((c) => ({
          metadata: { name: c.namespace, labels: {}, managedFields: [] },
        }));
        return { stdout: JSON.stringify({ items }), stderr: "", code: 0 };
      }
      if (args.includes("apply")) {
        labelled.push(options?.input ?? "");
      }
      return { stdout: "", stderr: "", code: 0 };
    },
  };
  await enrollPlatformNamespaces(repository, runner);
  return labelled;
}

async function enrolled(on: boolean): Promise<string[]> {
  return (await applied(on, "enforce"))
    .filter((manifest) => /image-policy|policy\.sigstore/.test(manifest))
    .map((manifest) => /name: (\S+)/.exec(manifest)![1]!);
}

async function ambient(
  on: boolean,
  mode: "enforce" | "audit" = "audit",
): Promise<string[]> {
  return (await applied(on, mode))
    .filter((manifest) => /istio\.io\/dataplane-mode: "?ambient/.test(manifest))
    .map((manifest) => /name: (\S+)/.exec(manifest)![1]!);
}

test("with the flag on the platform labels agentgateway-system ambient, in every inventory mode", async () => {
  assert.deepEqual(await ambient(true, "audit"), ["agentgateway-system"]);
  assert.deepEqual(await ambient(true, "enforce"), ["agentgateway-system"]);
});

test("with the flag off no namespace is labelled ambient and agentgateway-system is untouched", async () => {
  assert.deepEqual(await ambient(false), []);
  const manifests = await applied(false, "enforce");
  assert.ok(
    manifests.every((manifest) => !/agentgateway-system/.test(manifest)),
  );
});

test("agentgateway-system is enrolled in image admission by default, with no exemption", async () => {
  for (const name of ["local", "managed-example"]) {
    const base = await repositoryNamed(name);
    assert.equal(
      base.environment.enrollmentExemptions?.["agentgateway-system"],
      undefined,
    );
  }
  assert.ok((await enrolled(true)).includes("agentgateway-system"));
  assert.ok(!(await enrolled(false)).includes("agentgateway-system"));
});

test("turning the flag off releases only the label kore-mesh-enrollment owns", async () => {
  const repository = await local(false);
  const { runner: base } = cluster(repository, true);
  const ambientLabels = { "istio.io/dataplane-mode": "ambient" };
  const applies: { manager: string; input: string }[] = [];
  const runner: Runner = {
    async run(command, args, options) {
      if (command === "helm") {
        return base.run(command, args, options);
      }
      if (args.includes("namespaces")) {
        const items = [
          ...repository.catalog.components.map((c) => c.namespace),
          "agentgateway-system",
        ].map((name) => ({
          metadata: {
            name,
            labels: name === "agentgateway-system" ? ambientLabels : {},
            managedFields:
              name === "agentgateway-system"
                ? [{ manager: "kore-mesh-enrollment" }]
                : [],
          },
        }));
        items.push({
          metadata: {
            name: "owned-by-someone-else",
            labels: ambientLabels,
            managedFields: [{ manager: "kubectl-label" }],
          },
        });
        return { stdout: JSON.stringify({ items }), stderr: "", code: 0 };
      }
      if (args.includes("apply")) {
        applies.push({
          manager: args.find((a) => a.startsWith("--field-manager="))!,
          input: options?.input ?? "",
        });
      }
      return { stdout: "", stderr: "", code: 0 };
    },
  };
  await enrollPlatformNamespaces(repository, runner);
  assert.deepEqual(applies, [
    {
      manager: "--field-manager=kore-mesh-enrollment",
      input:
        "apiVersion: v1\nkind: Namespace\nmetadata:\n  name: agentgateway-system\n",
    },
  ]);
});
