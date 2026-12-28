import { expect, test } from "vitest";
import {
  loadRepository,
  type ApprovedImageManifest,
  type BackupFacts,
  type Repository,
} from "../../src/config/index.js";
import { render } from "./gateway-service-support.js";

const facts: BackupFacts = {
  targetKind: "interim",
  services: {
    leads: { hasData: true, backedUpDatabases: ["leads-db"] },
    shop: { hasData: false, backedUpDatabases: [] },
  },
};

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

async function vps(
  on: boolean,
  backupFacts?: BackupFacts,
): Promise<Repository> {
  const repository = await loadRepository("vps");
  const handed = backupFacts !== undefined;
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, "database-backups": on },
      ...(handed ? { backup: backupDeclaration } : {}),
    },
    backupFacts,
    ...(handed
      ? {
          sopsRecipients: throwawayRecipients,
          approved: withBackupImage(repository.approved),
        }
      : {}),
  };
}

function factsMap(output: string): string | undefined {
  return output
    .split(/^---$/m)
    .filter(
      (document) =>
        /^kind: ConfigMap$/m.test(document) &&
        /^  name: kore-backup-facts$/m.test(document),
    )
    .map((document) =>
      document
        .split("\n")
        .filter((line) => !line.startsWith("# Source:"))
        .join("\n")
        .trim(),
    )[0];
}

test("with database-backups on, vps renders the facts ConfigMap in kore-system, with the target kind, each service's has-data fact and its backed-up database names", async () => {
  expect(factsMap(render(await vps(true, facts)))).toBe(
    `apiVersion: v1
kind: ConfigMap
metadata:
  name: kore-backup-facts
  namespace: kore-system
  labels: {app.kubernetes.io/managed-by: Helm}
data:
  targetKind: "interim"
  services.json: "{\\"leads\\":{\\"backedUpDatabases\\":[\\"leads-db\\"],\\"hasData\\":true},\\"shop\\":{\\"backedUpDatabases\\":[],\\"hasData\\":false}}"`,
  );
});

test("with database-backups on, a service with data and no backed-up database list refuses the render, naming the service", async () => {
  const withoutList: BackupFacts = {
    targetKind: "interim",
    services: { leads: { hasData: true } },
  };
  const repository = await vps(true, withoutList);
  expect(() => render(repository)).toThrow(
    /leads[\s\S]*backed-up database list/,
  );
});

test("the ConfigMap follows the overlay: an off-host kind is published as off-host", async () => {
  const output = render(await vps(true, { ...facts, targetKind: "off-host" }));
  expect(factsMap(output)).toContain('targetKind: "off-host"');
});

test("with database-backups off nothing of the facts ConfigMap renders, whatever facts are handed in", async () => {
  expect(factsMap(render(await vps(false, facts)))).toBeUndefined();
  expect(factsMap(render(await vps(false)))).toBeUndefined();
});

test("with database-backups on and no facts handed in, the render refuses, naming the field and the fix", async () => {
  const repository = await vps(true);
  const job = JSON.stringify({
    image: "registry.example/kore-backup@sha256:0",
  });
  expect(() => render(repository, ["--set-json", `backupJob=${job}`])).toThrow(
    /backupFacts must be handed in by kore while database-backups is on: declare backup\.target in the environment overlay, or turn database-backups off/,
  );
});
