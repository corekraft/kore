import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { componentValues, type Repository } from "../../src/config/index.js";

export const flag = "openbao-restore-login";
export const restoreLayer =
  "infra/environments/nonprod/values/openbao-restore-login.yaml";
export const memorySealLayer =
  "infra/environments/common/values/openbao-memory-seal.yaml";
export const mount = "kore-backup-restore";
export const roleName = "kore-backup-openbao-restore";
export const serviceAccount = "kore-backup-openbao-restore";
export const namespace = "kore-backup";
export const sealMountPath = "/openbao/seal";
export const sealHostPath = "/run/kore/openbao";

export type Volume = {
  name: string;
  hostPath?: { path: string; type: string };
};
export type VolumeMount = { name: string; mountPath: string; readOnly?: boolean };
export type Section = { header: string; text: string };
export type NamedDifference = { header: string; text: string; reason: string };

const auditReason =
  "The audit block writes the audit log; OpenBao 2.7.3 refuses the audit request in self-initialization.";
const clusterReason =
  "Only the restore layer sets cluster_name to kore-nonprod. The nonprod OpenBao reports that name so its OpenTofu stack accepts it.";

export const restoreDifferences: NamedDifference[] = [
  {
    header: 'cluster_name = "kore-nonprod"',
    text: 'cluster_name = "kore-nonprod"',
    reason: clusterReason,
  },
  {
    header: 'audit "file" "file"',
    text: [
      'audit "file" "file" {',
      "  options {",
      '    file_path = "/openbao/audit/audit.log"',
      "  }",
      "}",
    ].join("\n"),
    reason: auditReason,
  },
  {
    header: 'initialize "restore-auth"',
    text: [
      'initialize "restore-auth" {',
      '  request "enable-restore-auth" {',
      '    operation = "update"',
      '    path = "sys/auth/kore-backup-restore"',
      "    data = {",
      '      type = "kubernetes"',
      "    }",
      "  }",
      "}",
    ].join("\n"),
    reason:
      "Self-initialization enables the restore login's own Kubernetes auth mount before OpenTofu can log in on a rebuild.",
  },
  {
    header: 'initialize "restore-config"',
    text: [
      'initialize "restore-config" {',
      '  request "configure-restore-auth" {',
      '    operation = "update"',
      '    path = "auth/kore-backup-restore/config"',
      "    data = {",
      '      kubernetes_host = "https://kubernetes.default.svc"',
      "    }",
      "  }",
      "}",
    ].join("\n"),
    reason:
      "Self-initialization points the restore login at the Kubernetes API before OpenTofu can log in on a rebuild.",
  },
  {
    header: 'initialize "restore-policy"',
    text: [
      'initialize "restore-policy" {',
      '  request "write-restore-policy" {',
      '    operation = "update"',
      '    path = "sys/policies/acl/kore-backup-openbao-restore"',
      "    data = {",
      String.raw`      policy = "path \"sys/storage/raft/snapshot\" {\n  capabilities = [\"update\"]\n}\n"`,
      '      ttl = "8h"',
      "    }",
      "  }",
      "}",
    ].join("\n"),
    reason:
      "Self-initialization writes the snapshot-only policy that limits the restore login to a restore.",
  },
  {
    header: 'initialize "restore-role"',
    text: [
      'initialize "restore-role" {',
      '  request "write-restore-role" {',
      '    operation = "update"',
      '    path = "auth/kore-backup-restore/role/kore-backup-openbao-restore"',
      "    data = {",
      '      bound_service_account_names = ["kore-backup-openbao-restore"]',
      '      bound_service_account_namespaces = ["kore-backup"]',
      '      audience = "openbao-restore"',
      '      token_policies = ["kore-backup-openbao-restore"]',
      "      token_ttl = 900",
      "      token_max_ttl = 900",
      "      token_no_default_policy = true",
      "    }",
      "  }",
      "}",
    ].join("\n"),
    reason:
      "Self-initialization writes the restore role that binds the restore ServiceAccount before OpenTofu runs.",
  },
];
export const memorySealDifferences: NamedDifference[] = [
  {
    header: 'initialize "audit"',
    text: [
      'initialize "audit" {',
      '  request "enable-audit" {',
      '    operation = "update"',
      '    path = "sys/audit/file"',
      "    data = {",
      '      type = "file"',
      "      options = {",
      '        file_path = "/openbao/audit/audit.log"',
      "      }",
      "    }",
      "  }",
      "}",
    ].join("\n"),
    reason: auditReason,
  },
];
export const allNamedDifferences = [
  ...restoreDifferences,
  ...memorySealDifferences,
];

function differenceReason(header: string): string | undefined {
  return allNamedDifferences.find(
    (difference) => difference.header === header,
  )?.reason;
}

export function assertNamedDifferences(
  items: Section[],
  expected: NamedDifference[],
  layer: string,
): void {
  for (const difference of expected) {
    const matches = items.filter(({ header }) => header === difference.header);
    assert.equal(
      matches.length,
      1,
      `${layer} must hold exactly one ${difference.header} section: ${difference.reason}`,
    );
    assert.equal(
      matches[0]?.text,
      difference.text,
      `${layer} ${difference.header} must hold its exact value: ${difference.reason}`,
    );
  }
  const expectedHeaders = expected.map(({ header }) => header).sort();
  const namedHeaders = items
    .map(({ header }) => header)
    .filter((header) => differenceReason(header) !== undefined)
    .sort();
  assert.deepEqual(
    namedHeaders,
    expectedHeaders,
    `${layer} must hold only its named differences. The named differences are: ${expectedHeaders.join(" ")}`,
  );
}

export function seal(items: Section[], layer: string): string {
  const found = items.find(({ header }) =>
    header.startsWith('seal "static"'),
  );
  assert.ok(
    found,
    `No seal "static" stanza in ${layer}. Add it, so that OpenBao reads the key from file:///openbao/seal/static-seal.key.`,
  );
  return found.text;
}

export function sections(config: string): Section[] {
  const result: Section[] = [];
  let current: string[] = [];
  let depth = 0;
  for (const line of config.split("\n")) {
    if (line.trim() === "" && current.length === 0) {
      continue;
    }
    current.push(line);
    for (const character of line) {
      if (character === "{") {
        depth += 1;
      }
      if (character === "}") {
        depth -= 1;
      }
    }
    if (depth === 0 && line.trim() !== "") {
      const text = current.join("\n").trim();
      current = [];
      if (text !== "") {
        result.push({
          header: (text.split("\n")[0] ?? "").replace(/ \{$/, ""),
          text,
        });
      }
    }
  }
  if (current.length > 0) {
    const text = current.join("\n").trim();
    if (text !== "") {
      result.push({
        header: (text.split("\n")[0] ?? "").replace(/ \{$/, ""),
        text,
      });
    }
  }
  return result;
}

export type RaftValues = {
  server: {
    ha: { raft: { config: string } };
    volumes?: Volume[];
    volumeMounts?: VolumeMount[];
  };
};

export async function readValues(
  repository: Repository,
  path: string,
): Promise<RaftValues> {
  const text = await readFile(join(repository.root, path), "utf8");
  return JSON.parse(text) as RaftValues;
}

export async function readConfig(
  repository: Repository,
  path: string,
): Promise<string> {
  return (await readValues(repository, path)).server.ha.raft.config;
}

export function policyPaths(config: string): string[] {
  return [...config.matchAll(/path \\"([^\\"]*)\\"/g)].map(
    (match) => match[1] ?? "",
  );
}

export function openbaoLayers(repository: Repository): string[] {
  const component = repository.catalog.components.find(
    (entry) => entry.name === "openbao",
  );
  assert.ok(
    component,
    "infra/catalog/components.yaml must hold the component openbao.",
  );
  return componentValues(repository, component);
}

export function withFlag(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [flag]: on },
    },
  };
}
