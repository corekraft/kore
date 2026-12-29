import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import {
  enabledComponents,
  loadRepository,
  openbaoSnapshotsFlag,
  releaseOwner,
  type ApprovedImageManifest,
  type Repository,
} from "../../src/config/index.js";
import {
  composeChartDelivery,
  helmTemplateArgs,
  helmUpgradeArgs,
} from "../../src/platform/index.js";
import {
  composeEnvironmentDelivery,
  lockFor,
} from "./chart-delivery-render-support.js";

const limit = 100_000;

function oversizeArgument(
  profile: string,
  repository: Repository,
): string | undefined {
  for (const component of enabledComponents(repository)) {
    if (component.kind === "manifest") {
      continue;
    }
    for (const [command, args] of [
      ["upgrade", helmUpgradeArgs(repository, component)],
      ["template", helmTemplateArgs(repository, component)],
    ] as const) {
      for (const [position, argument] of args.entries()) {
        const size = Buffer.byteLength(argument, "utf8");
        if (size > limit) {
          const flag =
            position > 0 && args[position - 1]?.startsWith("--")
              ? `${args[position - 1]} `
              : "";
          const name = argument.includes("=")
            ? argument.slice(0, argument.indexOf("="))
            : argument.slice(0, 40);
          return `${profile}: the ${command} of release ${component.name} has argument ${flag}${name} of ${size} bytes, over ${limit} bytes`;
        }
      }
    }
  }
  return undefined;
}

for (const environment of [
  "local",
  "managed-example",
  "nonprod",
  "prod",
  "vps",
]) {
  test(`the real environment overlays give every release no helm argument over 100 000 bytes in ${environment}`, async () => {
    const repository = await composeEnvironmentDelivery(
      await loadRepository(environment),
    );
    const oversize = oversizeArgument(
      `the real environment overlays in ${environment}`,
      repository,
    );
    if (oversize !== undefined) {
      throw new Error(oversize);
    }
  });
}

const issuerNotYetDeliveredFlag = "external-gateway-static-listener";

const backupDeclaration: NonNullable<Repository["environment"]["backup"]> = {
  schedule: "03:30",
  target: {
    endpoint: "https://s3.example.com",
    bucket: "kore-backup-test",
    region: "local",
    pathStyle: true,
    kind: "interim",
    credentials: { secret: "kore-backup-target-test" },
  },
  retention: { daily: 14 },
};

const throwawayRecipients = [
  "age1aglys0k0t0veac06u7qxwnnss58830kckc6fdn4y049dzvejx4vsl2f0hu",
  "age15rqqd3c7t086rv5twzel6yf6k86qqc4p39gdgsau2d846puf94ese5axdq",
];

function withBackupImage(
  approved: ApprovedImageManifest,
): ApprovedImageManifest {
  return {
    ...approved,
    images: approved.images.map((entry) =>
      entry.name === "kore-backup"
        ? {
            ...entry,
            image: `registry.example/kore-backup@sha256:${"0".repeat(64)}`,
          }
        : entry,
    ),
  };
}

function withFlags(
  repository: Repository,
  on: (flag: string) => boolean,
): Repository {
  const flags = new Set([
    ...Object.keys(repository.environment.features ?? {}),
    ...repository.catalog.components.flatMap((component) =>
      component.featureFlag === undefined ? [] : [component.featureFlag],
    ),
  ]);
  const features = Object.fromEntries(
    [...flags].map((flag) => [flag, on(flag)]),
  );
  const backups = features["database-backups"] === true;
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features,
      ...(backups ? { backup: backupDeclaration } : {}),
    },
    ...(backups
      ? {
          backupFacts: { targetKind: "interim" as const, services: {} },
          sopsRecipients: throwawayRecipients,
          approved: withBackupImage(repository.approved),
        }
      : {}),
  };
}

test("the all-flags-on profile of argocd-release-render.spec.ts gives every release no helm argument over 100 000 bytes", async () => {
  const base = await loadRepository("local");
  const flagged = withFlags(
    base,
    (flag) =>
      flag !== issuerNotYetDeliveredFlag && flag !== openbaoSnapshotsFlag,
  );
  const handedOver = enabledComponents(flagged).filter(
    (component) =>
      releaseOwner(flagged.environment, component) === "argocd",
  );
  const directory = await mkdtemp(join(tmpdir(), "kore-argocd-size-"));
  const lockPath = join(directory, "platform-charts.lock.json");
  await writeFile(lockPath, JSON.stringify(lockFor(handedOver)));
  const repository = await composeChartDelivery(
    { ...flagged, chartDelivery: undefined },
    lockPath,
  );
  const oversize = oversizeArgument(
    "the all-flags-on profile of argocd-release-render.spec.ts",
    repository,
  );
  if (oversize !== undefined) {
    throw new Error(oversize);
  }
  const delivery = repository.catalog.components.find(
    (component) => component.name === "kore-config-delivery",
  );
  if (
    delivery === undefined ||
    !repository.chartDelivery?.releaseValues?.["kore-platform-config"]?.length
  ) {
    throw new Error(
      `the all-flags-on profile of argocd-release-render.spec.ts has no kore-config-delivery release values; the size guard cannot see them`,
    );
  }
});
