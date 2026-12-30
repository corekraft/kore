import { dirname, join } from "node:path";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { loadRepository } from "../../../src/config/index.js";
import { ProcessRunner } from "../../../src/runtime/index.js";
import { restoreDrillFilePath } from "../../../src/security/secrets-restore-drill-file.js";

const madeUpDrill = {
  schemaVersion: 1,
  environment: "kore-nonprod",
  drill: "made-up-nonprod-restore-drill",
  date: "2026-12-29T12:00:00.000Z",
  snapshotId: "2026-12-29T03-00-00Z",
  sealKeyId: "made-up-nonprod-static-seal-1",
  valueSha256: "a".repeat(64),
  run: "made-up-run-link",
};

async function renderWith(restoreDrill?: unknown): Promise<string> {
  const repository = await loadRepository("local");
  const args = [
    "template",
    "secrets-api",
    join(repository.root, "apps/secrets-api/charts/workload"),
  ];
  if (restoreDrill !== undefined) {
    args.push("--set-json", `restoreDrill=${JSON.stringify(restoreDrill)}`);
  }
  const { stdout } = await new ProcessRunner().run("helm", args, {
    capture: true,
  });
  return stdout;
}

interface Doc {
  kind?: string;
  metadata?: { name?: string };
  data?: Record<string, string>;
  spec?: {
    template?: {
      metadata?: { annotations?: Record<string, string> };
      spec?: {
        containers?: {
          volumeMounts?: {
            name: string;
            mountPath: string;
            readOnly?: boolean;
          }[];
        }[];
        volumes?: { name: string; configMap?: { name: string } }[];
      };
    };
  };
}

function docOf(rendered: string, kind: string, name: string): Doc | undefined {
  return (
    parseAllDocuments(rendered)
      .map((document) => document.toJS() as Doc | null)
      .find(
        (document) =>
          document?.kind === kind && document.metadata?.name === name,
      ) ?? undefined
  );
}

test("renders the drill into a ConfigMap, mounted read only where the server reads it", async () => {
  const rendered = await renderWith(madeUpDrill);
  const configMap = docOf(rendered, "ConfigMap", "secrets-api-restore-drill");
  expect(JSON.parse(configMap?.data?.["restore-drill.json"] ?? "")).toEqual(
    madeUpDrill,
  );
  const deployment = docOf(rendered, "Deployment", "secrets-api");
  expect(
    deployment?.spec?.template?.spec?.containers?.[0]?.volumeMounts,
  ).toContainEqual({
    name: "restore-drill",
    mountPath: dirname(restoreDrillFilePath),
    readOnly: true,
  });
  expect(deployment?.spec?.template?.spec?.volumes).toContainEqual({
    name: "restore-drill",
    configMap: { name: "secrets-api-restore-drill" },
  });
});

test("renders an empty drill file when no release names a drill, so the server refuses", async () => {
  const configMap = docOf(
    await renderWith(),
    "ConfigMap",
    "secrets-api-restore-drill",
  );
  expect(configMap?.data?.["restore-drill.json"]).toBe("");
});

test("accepts a drill that names the Job of its snapshot", async () => {
  expect(
    await renderWith({ ...madeUpDrill, snapshotJob: "made-up-snapshot-job-1" }),
  ).toContain("made-up-snapshot-job-1");
});

test.each([
  [
    "a field that the schema does not know",
    { ...madeUpDrill, extra: "made-up" },
  ],
  [
    "a missing required field",
    Object.fromEntries(
      Object.entries(madeUpDrill).filter(([key]) => key !== "sealKeyId"),
    ),
  ],
  [
    "a value hash that is not a SHA-256 hex digest",
    { ...madeUpDrill, valueSha256: "not-a-digest" },
  ],
])("refuses a drill with %s", async (_name, drill) => {
  await expect(renderWith(drill)).rejects.toThrow(/restoreDrill/);
});

test("a change of the drill changes its checksum on the pod template, so the pods restart", async () => {
  const checksumOf = async (drill: unknown) =>
    docOf(await renderWith(drill), "Deployment", "secrets-api")?.spec?.template
      ?.metadata?.annotations?.["checksum/restore-drill"];
  const before = await checksumOf(madeUpDrill);
  expect(before).toMatch(/^[0-9a-f]{64}$/);
  expect(
    await checksumOf({ ...madeUpDrill, drill: "made-up-nonprod-drill-2" }),
  ).not.toBe(before);
});
