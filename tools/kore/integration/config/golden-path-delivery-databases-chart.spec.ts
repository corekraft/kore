import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";
import { composeGoldenPathDelivery } from "../../src/platform/index.js";
import { ProcessRunner, type Runner } from "../../src/runtime/index.js";
import { withoutSourceHeaders } from "./golden-source-headers-support.js";

const run = promisify(execFile);
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
    signer: "s",
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
    signer: "s",
  },
});
const entry = {
  name: "auth-db",
  version: 17,
  size: "1Gi",
  retentionPolicy: "Retain",
};

let scratch: string;

beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "kore-tpl-"));
  await mkdir(join(scratch, "templates"));
  await writeFile(
    join(scratch, "Chart.yaml"),
    "apiVersion: v2\nname: expression\nversion: 0.1.0\n",
  );
  await writeFile(
    join(scratch, "templates/result.yaml"),
    "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: result\ndata:\n  result: {{ tpl .Values.expression .Values.record | quote }}\n",
  );
});

afterAll(async () => {
  await rm(scratch, { recursive: true, force: true });
});

async function delivery(...extra: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set-string",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set-string",
    `revision=${"c".repeat(40)}`,
    "--set-string",
    "environment=local",
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set-string",
    "ingress.platformDomain=kore.internal",
    "--set-string",
    "ingress.gatewayClassName=agentgateway",
    ...extra,
  ]);
  return stdout;
}

const valuesLine = /^ {10}values: '(.*)'$/m;

async function expressionWhileOn(): Promise<string> {
  const rendered = await delivery("--set", "serviceDatabases=true");
  return valuesLine.exec(rendered)![1]!;
}

async function evaluate(spec: object): Promise<unknown> {
  const input = join(scratch, "input.json");
  await writeFile(
    input,
    JSON.stringify({
      expression: await expressionWhileOn(),
      record: { spec },
    }),
  );
  const { stdout } = await run("helm", [
    "template",
    "expression",
    scratch,
    "-f",
    input,
  ]);
  const quoted = /^ {2}result: (".*")$/m.exec(stdout)![1]!;
  return JSON.parse(JSON.parse(quoted) as string) as unknown;
}

test("with serviceDatabases off the ApplicationSet renders as its golden render, which holds the Undercurrent record back", async () => {
  const root = await findRoot();
  const golden = await readFile(
    join(
      root,
      "tools/kore/integration/config/fixtures/golden-path-delivery-default.golden.yaml",
    ),
    "utf8",
  );
  for (const rendered of [
    await delivery("--set-json", 'heldServices=["lanes"]'),
    await delivery(
      "--set-json",
      'heldServices=["lanes"]',
      "--set",
      "serviceDatabases=false",
    ),
  ]) {
    expect(withoutSourceHeaders(rendered).trimEnd()).toBe(
      withoutSourceHeaders(golden).trimEnd(),
    );
  }
});

test("with serviceDatabases on the helm source gains only the values string, and keeps its parameters", async () => {
  const off = await delivery();
  const on = await delivery("--set", "serviceDatabases=true");
  expect(on).toContain(
    `        helm:\n          values: '{{ dict "databases" (dig "databases" (list) .spec) | toJson }}'\n          parameters:\n            - name: service\n`,
  );
  expect(on.replace(new RegExp(`${valuesLine.source}\n`, "m"), "")).toBe(off);
});

test("the values string gives a record's databases entry to the workload", async () => {
  await expect(
    evaluate({ organization: "acme", databases: [entry] }),
  ).resolves.toEqual({ databases: [entry] });
});

test("the values string gives an empty list for a record whose spec has no databases, so the sync does not fail on it", async () => {
  await expect(evaluate({ organization: "acme" })).resolves.toEqual({
    databases: [],
  });
});

function committing(databases: object[]): Runner {
  const processes = new ProcessRunner();
  return {
    run: async (command, args, options) => {
      if (command !== "git") {
        return processes.run(command, args, options);
      }
      const replies: Record<string, string> = {
        remote: "https://github.com/corekraft/kore.git",
        "rev-parse": "c".repeat(40),
        "ls-tree": "infra/services/auth.yaml",
        show: JSON.stringify({
          kind: "Service",
          metadata: { name: "auth" },
          spec: { organization: "acme", databases },
        }),
      };
      return { stdout: replies[args[0]!]!, stderr: "", code: 0 };
    },
  };
}

async function compose(...databases: object[]) {
  const lock = join(scratch, "template-images.lock.json");
  await writeFile(
    lock,
    JSON.stringify({ entries: JSON.parse(lockEntries) as object }),
  );
  const repository = await loadRepository("local");
  return composeGoldenPathDelivery(
    {
      ...repository,
      environment: {
        ...repository.environment,
        features: {
          ...repository.environment.features,
          "golden-path-databases": true,
        },
      },
    },
    committing(databases),
    lock,
  );
}

test("composition accepts a record whose primary entry the workload chart renders", async () => {
  const composed = await compose(entry);
  expect(composed.goldenPathDelivery?.serviceDatabases).toBe(true);
});

test.each([
  [
    "a name the Service record allows and the chart does not, over 50 characters",
    { ...entry, name: `auth-db-${"x".repeat(55)}` },
    "the limit is 50",
  ],
  [
    "a name that is neither the primary nor under it",
    { ...entry, name: "reports" },
    'must be named "auth-db"',
  ],
])("%s is refused before apply", async (_name, database, reason) => {
  await expect(compose(database)).rejects.toThrow(reason);
});
