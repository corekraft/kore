import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import {
  databaseBackupsDeliveryArgs,
  databaseRoutesDeliveryArgs,
  enabledComponents,
  findRoot,
  loadRepository,
  openbaoSnapshotsFlag,
  platformArgocdDeliveryFlag,
  sealedSecretDeliveryArgs,
  type ApprovedImageManifest,
  type Repository,
} from "../src/config/index.js";
import { composeChartDelivery } from "../src/platform/index.js";

const run = promisify(execFile);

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

const sealedSecretDeclaration: NonNullable<
  Repository["environment"]["sealedSecretDelivery"]
> = {
  repoURL: "https://github.com/corekraft/kore.git",
  namespaces: ["cert-manager", "kore-backup"],
};

const releaseSigner =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.26.0";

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

export async function withFlags(on: boolean): Promise<Repository> {
  const repository = await loadRepository("local");
  const flags = new Set([
    ...Object.keys(repository.environment.features ?? {}),
    ...repository.catalog.components.flatMap((c) =>
      c.featureFlag === undefined ? [] : [c.featureFlag],
    ),
  ]);
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...Object.fromEntries(
          [...flags].map((flag) => [flag, on && flag !== openbaoSnapshotsFlag]),
        ),
        [platformArgocdDeliveryFlag]: true,
      },
      ...(on
        ? {
            backup: backupDeclaration,
            sealedSecretDelivery: sealedSecretDeclaration,
            gateways: {
              ...repository.environment.gateways,
              external: {
                namespace: "kore-system",
                name: "kore-gateway-external",
                port: 443,
                issuer: "letsencrypt-staging",
              },
            },
          }
        : {}),
    },
    ...(on
      ? {
          backupFacts: { targetKind: "interim" as const, services: {} },
          sopsRecipients: throwawayRecipients,
          approved: withBackupImage(repository.approved),
        }
      : {}),
  };
}

export function withBackedUpDatabase(repository: Repository): Repository {
  return {
    ...repository,
    backupFacts: {
      targetKind: "interim",
      services: {
        "sample-app": { hasData: true, backedUpDatabases: ["orders"] },
      },
    },
  };
}

export async function composed(repository: Repository): Promise<Repository> {
  const digest = `sha256:${"a".repeat(64)}`;
  const dir = await mkdtemp(join(tmpdir(), "kore-delivery-schema-"));
  const lockPath = join(dir, "platform-charts.lock.json");
  await writeFile(
    lockPath,
    JSON.stringify({
      version: 1,
      authorizedSigners: [releaseSigner],
      entries: Object.fromEntries(
        argocdOwned(repository).map((name) => [
          name,
          {
            chart: `registry.example.com/charts/${name}`,
            digest,
            signer: releaseSigner,
          },
        ]),
      ),
    }),
  );
  return composeChartDelivery(
    repository,
    lockPath,
    "0123456789abcdef0123456789abcdef01234567",
  );
}

export const argocdOwned = (repository: Repository): string[] =>
  enabledComponents(repository)
    .filter((c) => c.owner === "argocd")
    .map((c) => c.name);

const syncWaveAndCaArgs = (delivery: {
  argocdCoreSyncWaves?: true;
  inClusterCa?: boolean;
}): string[] => [
  ...(delivery.argocdCoreSyncWaves === true
    ? ["--set", "argocdCoreSyncWaves=true"]
    : []),
  ...(delivery.inClusterCa === true ? ["--set", "inClusterCa=true"] : []),
];

function constraintAdmissionArgs(delivery: {
  pvcOwnership?: true;
  signinTestUserGuard?: true;
}): string[] {
  return [
    ...(delivery.pvcOwnership === true ? ["--set", "pvcOwnership=true"] : []),
    ...(delivery.signinTestUserGuard === true
      ? ["--set", "signinTestUserGuard=true"]
      : []),
  ];
}

async function writeValuesFile(
  delivery: Pick<
    NonNullable<Awaited<ReturnType<typeof composed>>["chartDelivery"]>,
    "charts" | "namespaces" | "releaseValues"
  >,
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "kore-delivery-render-"));
  const path = join(dir, "values.json");
  await writeFile(
    path,
    JSON.stringify({
      charts: delivery.charts,
      namespaces: delivery.namespaces,
      releaseValues: delivery.releaseValues,
    }),
  );
  return path;
}

export async function renderDelivery(
  repository: Repository,
  extra: string[] = [],
): Promise<{
  handedOver: string[];
  applications: string[];
  docs: string[];
}> {
  const { chartDelivery } = await composed(repository);
  assert.ok(chartDelivery);
  const valuesPath = await writeValuesFile(chartDelivery);
  try {
    const { stdout } = await run("helm", [
      "template",
      "kore-config-delivery",
      join(await findRoot(), "infra/charts/platform-config-delivery"),
      "--values",
      valuesPath,
      "--set-string",
      `gatewayClassName=${chartDelivery.gatewayClassName}`,
      "--set-string",
      `platformDomain=${chartDelivery.platformDomain}`,
      "--set-string",
      `platformHostname=${chartDelivery.platformHostname}`,
      ...databaseRoutesDeliveryArgs(chartDelivery),
      ...syncWaveAndCaArgs(chartDelivery),
      ...(chartDelivery.backupRequests ? ["--set", "backupRequests=true"] : []),
      ...(chartDelivery.backupWatcher ? ["--set", "backupWatcher=true"] : []),
      ...(chartDelivery.workloadDefaults === true
        ? ["--set", "workloadDefaults=true"]
        : []),
      ...constraintAdmissionArgs(chartDelivery),
      ...(chartDelivery.listenerSetHostnameOwnership === true
        ? ["--set", "listenerSetHostnameOwnership=true"]
        : []),
      ...(chartDelivery.externalGatewayAdmission === true
        ? ["--set", "externalGatewayAdmission=true"]
        : []),
      ...(chartDelivery.syncWindow === true ? ["--set", "syncWindow=true"] : []),
      ...(chartDelivery.serviceClassInstances === true
        ? ["--set", "serviceClassInstances=true"]
        : []),
      ...(chartDelivery.databaseRoleSplit === true
        ? ["--set", "databaseRoleSplit=true"]
        : []),
      ...databaseBackupsDeliveryArgs(chartDelivery),
      ...sealedSecretDeliveryArgs(chartDelivery),
      ...(chartDelivery.dynamicDdlCredential === true
        ? ["--set", "dynamicDdlCredential=true"]
        : []),
      ...(chartDelivery.appliedCommit === undefined
        ? []
        : ["--set-string", `appliedCommit=${chartDelivery.appliedCommit}`]),
      ...extra,
    ]);
    return {
      handedOver: argocdOwned(repository),
      docs: stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc)),
      applications: [
        ...stdout.matchAll(
          /^kind: Application\n {0}metadata:\n {2}name: (.+)$/gm,
        ),
      ].map((m) => m[1]!),
    };
  } finally {
    await rm(dirname(valuesPath), { recursive: true, force: true });
  }
}

function section(project: string, field: string, next: string): string {
  const start = project.indexOf(`\n  ${field}:`);
  const end = project.indexOf(`\n  ${next}:`, start);
  assert.ok(start >= 0 && end > start, `${field} sits before ${next}`);
  return project.slice(start, end);
}

export function admitted(project: string) {
  const whitelist = section(project, "clusterResourceWhitelist", "roles");
  const destinations = section(
    project,
    "destinations",
    "clusterResourceWhitelist",
  );
  return {
    whitelist,
    clusterKinds: [...whitelist.matchAll(/- group: (.*)\n\s+kind: (\S+)/g)].map(
      (m) => `${m[1]!.replaceAll('"', "")}/${m[2]!}`,
    ),
    destinations: [...destinations.matchAll(/ namespace: "(.+)"/g)].map(
      (m) => m[1]!,
    ),
  };
}

export const appProject = (docs: string[]) =>
  docs.find((d) => /^kind: AppProject$/m.test(d))!;
