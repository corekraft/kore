import {
  openbaoSnapshotsFlag,
  type ApprovedImageManifest,
  type Repository,
} from "../../src/config/index.js";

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

export function allFlagsOn(repository: Repository): Repository {
  const features = Object.fromEntries(
    Object.keys(repository.environment.features ?? {}).map((flag) => [
      flag,
      flag !== openbaoSnapshotsFlag,
    ]),
  );
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...features, "platform-shared-gateway": true },
      backup: backupDeclaration,
      gateways: {
        ...repository.environment.gateways,
        external: {
          namespace: "kore-system",
          name: "kore-gateway-external",
          port: 443,
          issuer: "letsencrypt-staging",
        },
      },
    },
    backupFacts: { targetKind: "interim", services: {} },
    sopsRecipients: throwawayRecipients,
    approved: withBackupImage(repository.approved),
  };
}
