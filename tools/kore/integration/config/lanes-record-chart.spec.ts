import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import {
  findRoot,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import {
  composeGoldenPathDelivery,
  lanesDeliveryValues,
} from "../../src/platform/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const run = promisify(execFile);
const revision = "c".repeat(40);
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
  },
});

async function delivery(environment: string, ...extra: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set",
    `revision=${revision}`,
    "--set",
    `environment=${environment}`,
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set",
    "serviceRecords=true",
    "--set",
    "recordsPath=infra/services",
    ...extra,
  ]);
  return stdout;
}

async function derivedExcludedServices(
  repository: Repository,
): Promise<string[]> {
  const directory = await mkdtemp(join(tmpdir(), "lanes-template-lock-"));
  try {
    const lockPath = join(directory, "template-images.lock.json");
    await writeFile(
      lockPath,
      JSON.stringify({ entries: JSON.parse(lockEntries) }),
    );
    const composed = await composeGoldenPathDelivery(
      repository,
      new ProcessRunner(),
      lockPath,
    );
    const { excludedServices = [] } = composed.goldenPathDelivery as {
      excludedServices?: string[];
    };
    return excludedServices;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("with lanes-delivery on in prod, the ApplicationSet selector leaves lanes out, so no Lanes Application is made", async () => {
  const repository = await loadRepository("prod");
  const on = {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, "lanes-delivery": true },
    },
  };
  expect(await lanesDeliveryValues(on)).toEqual({});
  const excludedServices = await derivedExcludedServices(on);
  expect(excludedServices).toContain("lanes");
  const rendered = await delivery(
    "prod",
    "--set-json",
    `excludedServices=${JSON.stringify(excludedServices)}`,
  );
  const selector = rendered.match(/operator: NotIn, values: \[([^\]]*)\]/)?.[1];
  expect(selector?.split(", ")).toEqual(
    expect.arrayContaining(excludedServices),
  );
});

for (const environment of ["nonprod", "prod"]) {
  test(`in ${environment}, the gate holds lanes back while lanes-delivery is off: the records Application leaves lanes.yaml out`, async () => {
    const repository = await loadRepository(environment);
    const held = await lanesDeliveryValues(repository);
    expect(held).toEqual({ heldServices: ["lanes"] });
    const rendered = await delivery(
      environment,
      "--set-json",
      'heldServices=["lanes"]',
    );
    expect(rendered).toContain('exclude: "{lanes.yaml,undercurrent.yaml}"');
    expect(rendered).toMatch(/operator: NotIn, values: \[lanes, undercurrent\]/);
  });
}
