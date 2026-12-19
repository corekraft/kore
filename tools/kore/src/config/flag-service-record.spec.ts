import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "./index.js";

interface Manifest {
  spec: Record<string, unknown> & {
    components?: Record<string, unknown>;
    databases?: Record<string, unknown>[];
  };
}

function flagServiceProblems(manifest: Manifest): string[] {
  const { spec } = manifest;
  return [
    ...ownerProblems(spec),
    ...environmentProblems(spec),
    ...componentProblems(spec),
    ...claimProblems(spec),
  ];
}

function ownerProblems(spec: Manifest["spec"]): string[] {
  return spec.organization === "platform"
    ? []
    : ["spec.organization must be platform, the owner of the flag service"];
}

function environmentProblems(spec: Manifest["spec"]): string[] {
  const only =
    Array.isArray(spec.environments) &&
    spec.environments.length === 1 &&
    spec.environments[0] === "local";
  return only
    ? []
    : [
        'spec.environments must be ["local"], the only environment the flag service is written for until its flag is on',
      ];
}

function componentProblems(spec: Manifest["spec"]): string[] {
  const problems: string[] = [];
  if (spec.components?.["bff"] === undefined) {
    problems.push("spec.components must name bff, the flag service BFF");
  }
  if (spec.components?.["frontend"] !== undefined) {
    problems.push(
      "spec.components must not name frontend: the flag service has no frontend",
    );
  }
  return problems;
}

function claimProblems(spec: Manifest["spec"]): string[] {
  const claims = spec.databases ?? [];
  const claim = claims[0];
  if (claims.length !== 1 || claim === undefined) {
    return ["spec.databases must hold one database claim"];
  }
  const expected: [string, unknown, string][] = [
    [
      "name",
      "flag-service-db",
      "spec.databases[0].name must be flag-service-db, the claim of the flag service",
    ],
    ["version", 18, "spec.databases[0].version must be 18"],
    ["size", "1Gi", 'spec.databases[0].size must be "1Gi"'],
    [
      "retentionPolicy",
      "Retain",
      'spec.databases[0].retentionPolicy must be "Retain", so the data outlives the workload',
    ],
    [
      "backup",
      false,
      "spec.databases[0].backup must be false until Step 10 of the flag service plan proves a restore drill",
    ],
  ];
  return expected
    .filter(([key, value]) => claim[key] !== value)
    .map(([, , message]) => message);
}

async function record(): Promise<Manifest> {
  const root = await findRoot();
  const text = await readFile(
    join(root, "infra/services/flag-service.yaml"),
    "utf8",
  );
  return JSON.parse(text) as Manifest;
}

function without(manifest: Manifest, path: string[]): Manifest {
  const copy = structuredClone(manifest);
  const parent = path
    .slice(0, -1)
    .reduce<Record<string, unknown>>(
      (node, key) => node[key] as Record<string, unknown>,
      copy as unknown as Record<string, unknown>,
    );
  delete parent[path.at(-1)!];
  return copy;
}

function withValue(
  manifest: Manifest,
  path: (string | number)[],
  value: unknown,
): Manifest {
  const copy = structuredClone(manifest);
  const parent = path
    .slice(0, -1)
    .reduce<Record<string | number, unknown>>(
      (node, key) => node[key] as Record<string | number, unknown>,
      copy as unknown as Record<string | number, unknown>,
    );
  parent[path.at(-1)!] = value;
  return copy;
}

test("the flag service record passes every field check", async () => {
  expect(flagServiceProblems(await record())).toEqual([]);
});

test("refuses a flag service record with no owner organization", async () => {
  const broken = without(await record(), ["spec", "organization"]);
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("spec.organization"),
  ]);
});

test("refuses a flag service record owned by an organization other than platform", async () => {
  const broken = withValue(await record(), ["spec", "organization"], "canary");
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("spec.organization"),
  ]);
});

test("refuses a flag service record that lists an environment beyond local", async () => {
  const broken = withValue(
    await record(),
    ["spec", "environments"],
    ["local", "nonprod"],
  );
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("spec.environments"),
  ]);
});

test("refuses a flag service record with no environments list", async () => {
  const broken = without(await record(), ["spec", "environments"]);
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("spec.environments"),
  ]);
});

test("refuses a flag service record with no bff component", async () => {
  const broken = without(await record(), ["spec", "components", "bff"]);
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("spec.components must name bff"),
  ]);
});

test("refuses a flag service record that adds a frontend component", async () => {
  const broken = withValue(
    await record(),
    ["spec", "components", "frontend"],
    {},
  );
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("must not name frontend"),
  ]);
});

test("refuses a flag service record whose database claim has another name", async () => {
  const broken = withValue(
    await record(),
    ["spec", "databases", 0, "name"],
    "flag-service-database",
  );
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("spec.databases[0].name"),
  ]);
});

test("refuses a flag service record whose database claim is not version 18", async () => {
  const broken = withValue(
    await record(),
    ["spec", "databases", 0, "version"],
    17,
  );
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("spec.databases[0].version"),
  ]);
});

test("refuses a flag service record whose database claim has no size", async () => {
  const broken = without(await record(), ["spec", "databases", "0", "size"]);
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("spec.databases[0].size"),
  ]);
});

test("refuses a flag service record whose database claim deletes its data with the workload", async () => {
  const broken = withValue(
    await record(),
    ["spec", "databases", 0, "retentionPolicy"],
    "Delete",
  );
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("spec.databases[0].retentionPolicy"),
  ]);
});

test("refuses a flag service record whose database claim turns backup on before Step 10 proves a restore", async () => {
  const broken = withValue(
    await record(),
    ["spec", "databases", 0, "backup"],
    true,
  );
  expect(flagServiceProblems(broken)).toEqual([
    expect.stringContaining("spec.databases[0].backup"),
  ]);
});
