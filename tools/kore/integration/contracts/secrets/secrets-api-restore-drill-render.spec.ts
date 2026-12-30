import { access, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  loadRepository,
  sealKeyIdOfEnvironment,
} from "../../../src/config/index.js";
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

async function renderWith(
  restoreDrill?: unknown,
  sealKeyId?: string,
): Promise<string> {
  const repository = await loadRepository("local");
  const args = [
    "template",
    "secrets-api",
    join(repository.root, "apps/secrets-api/charts/workload"),
  ];
  if (restoreDrill !== undefined) {
    args.push("--set-json", `restoreDrill=${JSON.stringify(restoreDrill)}`);
  }
  if (sealKeyId !== undefined) {
    args.push("--set-string", `sealKeyId=${sealKeyId}`);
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
          env?: { name: string; value?: string }[];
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

function envValueOf(rendered: string, name: string): string | undefined {
  return docOf(
    rendered,
    "Deployment",
    "secrets-api",
  )?.spec?.template?.spec?.containers?.[0]?.env?.find(
    (variable) => variable.name === name,
  )?.value;
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

async function environmentsListingOpenBao(root: string) {
  const listing: Awaited<ReturnType<typeof loadRepository>>[] = [];
  for (const folder of await readdir(join(root, "infra/environments"))) {
    if (
      !(await exists(
        join(root, "infra/environments", folder, "environment.yaml"),
      ))
    ) {
      continue;
    }
    const repository = await loadRepository(folder);
    if ((repository.environment.componentValues?.openbao ?? []).length > 0) {
      listing.push(repository);
    }
  }
  return listing;
}

test("renders, for each environment that lists OpenBao values, the seal key id its own winning config names, and refuses where it names none", async () => {
  const root = (await loadRepository("local")).root;
  const rendered: string[] = [];
  const refused: string[] = [];
  for (const repository of await environmentsListingOpenBao(root)) {
    const { environment } = repository;
    const component = repository.catalog.components.find(
      ({ name }) => name === "openbao",
    );
    if (component === undefined) {
      throw new Error("the component catalog declares no openbao component");
    }
    const sealKeyId = await sealKeyIdOfEnvironment(
      root,
      environment,
      component,
    ).catch((error: unknown) =>
      error instanceof Error ? error : new Error(String(error)),
    );
    if (sealKeyId instanceof Error) {
      expect(sealKeyId.message).toMatch(/static seal block/);
      refused.push(environment.name);
      continue;
    }
    expect(
      envValueOf(
        await renderWith(undefined, sealKeyId),
        "SECRETS_API_SEAL_KEY_ID",
      ),
    ).toBe(sealKeyId);
    rendered.push(environment.name);
  }
  expect(rendered).toContain("vps");
  expect(refused).toContain("nonprod");
});

test("refuses the seal key id of nonprod, which lists only a mirror layer, and never uses the common value", async () => {
  const root = (await loadRepository("local")).root;
  const repository = await loadRepository("nonprod");
  const component = repository.catalog.components.find(
    ({ name }) => name === "openbao",
  );
  await expect(
    sealKeyIdOfEnvironment(root, repository.environment, component!),
  ).rejects.toThrow(/static seal block/);
});

test("renders an empty seal key id when no release names one, so the gate refuses", async () => {
  expect(envValueOf(await renderWith(), "SECRETS_API_SEAL_KEY_ID")).toBe("");
});
