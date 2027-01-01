import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  loadRepository,
  type ApprovedImageManifest,
  type BackupFacts,
  type Repository,
} from "../../../src/config/index.js";
import { helmTemplateArgs } from "../../../src/platform/index.js";
import { withAbsoluteChart } from "../../../src/testing/index.js";

const copyArgument = "backupCopyDocuments";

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

export const throwawayRecipients = [
  "age1aglys0k0t0veac06u7qxwnnss58830kckc6fdn4y049dzvejx4vsl2f0hu",
  "age15rqqd3c7t086rv5twzel6yf6k86qqc4p39gdgsau2d846puf94ese5axdq",
];

export function withBackupImage(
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

export const copyFacts: BackupFacts = {
  targetKind: "interim",
  services: {
    leads: { hasData: true, backedUpDatabases: ["leads-db"] },
    shop: { hasData: true, backedUpDatabases: ["shop-db"] },
  },
};

export async function vpsRepository(
  on: boolean,
  backupFacts?: BackupFacts,
  platformPortal = false,
): Promise<Repository> {
  const repository = await loadRepository("vps");
  const handed = backupFacts !== undefined;
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "database-backups": on,
        "platform-portal": platformPortal,
      },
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

function chartArgs(repository: Repository): string[] {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return helmTemplateArgs(repository, component);
}

function helmRender(repository: Repository, args: string[]): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync("helm", withAbsoluteChart(repository, component, args), {
    cwd: repository.root,
    encoding: "utf8",
  });
}

export function renderPlatformConfig(repository: Repository): string {
  return helmRender(repository, chartArgs(repository));
}

export function renderWithoutCopyArgument(repository: Repository): string {
  const args = chartArgs(repository);
  const index = args.findIndex((arg) => arg.startsWith(`${copyArgument}=`));
  assert.ok(index > 0, `kore hands an ${copyArgument} argument to the chart`);
  return helmRender(repository, [
    ...args.slice(0, index - 1),
    ...args.slice(index + 1),
  ]);
}

export function renderWithCopyArgument(
  repository: Repository,
  documents: readonly Document[],
): string {
  return helmRender(repository, [
    ...chartArgs(repository),
    "--set-json",
    `${copyArgument}=${JSON.stringify(documents)}`,
  ]);
}

export type Document = Record<string, unknown>;

function yamlDocuments(text: string): Document[] {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): Document => JSON.parse(line));
}

function copyTemplateText(text: string): string {
  let fromCopyTemplate = false;
  const lines: string[] = [];
  for (const line of text.split("\n")) {
    const source = /^# Source: (.*)$/.exec(line);
    if (source !== null) {
      fromCopyTemplate = source[1]!.endsWith("templates/backup-copy.yaml");
    } else if (fromCopyTemplate) {
      lines.push(line);
    }
  }
  return lines.join("\n");
}

export function assertCopyDocuments(
  text: string,
  expected: readonly Document[],
): void {
  const rendered = yamlDocuments(copyTemplateText(text));
  assert.equal(
    rendered.length,
    expected.length,
    "every document rendered from backup-copy.yaml is one the stub returns, and each is rendered once",
  );
  const kinds = [...new Set(expected.map((document) => document.kind))];
  for (const kind of kinds) {
    assert.deepEqual(
      rendered.filter((document) => document.kind === kind),
      expected.filter((document) => document.kind === kind),
      `the ${String(kind)} documents, in the stub's order`,
    );
  }
}
