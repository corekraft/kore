import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  featureEnabled,
  isLocalProvider,
  keychainSecretReadFlag,
  type Environment,
  type Repository,
} from "../config/index.js";
import { withSecretsRedacted } from "../images/index.js";
import { sopsRunOptions, type Runner } from "../runtime/index.js";

export const cloudflareTokenSecretName = "cloudflare-token";
export const cloudflareTokenKey = "api-token";
export const cloudflareTokenChecksumAnnotation =
  "platform.kore.dev/document-sha256";

export interface TokenConsumer {
  name: string;
  flag: string;
  namespace: string;
  document: string;
}

export const tokenConsumers: readonly TokenConsumer[] = [
  {
    name: "external-dns",
    flag: "external-dns",
    namespace: "kore-external-dns",
    document: "cloudflare-external-dns.enc.yaml",
  },
  {
    name: "acme-dns01",
    flag: "acme-dns01",
    namespace: "cert-manager",
    document: "cloudflare-acme-dns01.enc.yaml",
  },
];

export function activeTokenConsumers(
  environment: Pick<Environment, "features">,
  consumers: readonly TokenConsumer[] = tokenConsumers,
): TokenConsumer[] {
  return consumers.filter((consumer) =>
    featureEnabled(environment, consumer.flag),
  );
}

function documentPath(
  root: string,
  environmentName: string,
  consumer: TokenConsumer,
): string {
  return join(
    root,
    "infra/environments",
    environmentName,
    "secrets",
    consumer.document,
  );
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function missingMessage(path: string, consumer: TokenConsumer): string {
  return `no token document at ${path}; create it with sops as a Secret named ${cloudflareTokenSecretName} in ${consumer.namespace} with stringData.${cloudflareTokenKey}, then rerun kore secrets tokens`;
}

function decryptMessage(path: string, error: unknown): string {
  return `could not decrypt ${path}: ${errorText(error)}; check that SOPS_AGE_KEY_FILE holds this environment's age identity and that .sops.yaml lists its recipient, then rerun kore secrets tokens`;
}

function tokenFromDocument(
  text: string,
  consumer: TokenConsumer,
  path: string,
): string {
  const document = (JSON.parse(text) ?? {}) as {
    kind?: unknown;
    metadata?: { name?: unknown; namespace?: unknown };
    stringData?: Record<string, unknown>;
  };
  if (
    document.kind !== "Secret" ||
    document.metadata?.name !== cloudflareTokenSecretName
  ) {
    throw new Error(
      `${path} is not a Secret named ${cloudflareTokenSecretName}; set kind and metadata.name with sops, then rerun kore secrets tokens`,
    );
  }
  if (document.metadata.namespace !== consumer.namespace) {
    throw new Error(
      `${path} names namespace ${String(document.metadata.namespace)}, but ${consumer.name} reads its token from ${consumer.namespace}; set metadata.namespace to ${consumer.namespace} with sops, then rerun kore secrets tokens`,
    );
  }
  const token = document.stringData?.[cloudflareTokenKey];
  if (typeof token !== "string" || token === "") {
    throw new Error(
      `${path} has no stringData.${cloudflareTokenKey}; set the Cloudflare token under that key with sops, then rerun kore secrets tokens`,
    );
  }
  return token;
}

export function tokenSecretManifest(
  consumer: TokenConsumer,
  token: string,
  checksum: string,
) {
  return {
    apiVersion: "v1",
    kind: "Secret",
    metadata: {
      name: cloudflareTokenSecretName,
      namespace: consumer.namespace,
      annotations: { [cloudflareTokenChecksumAnnotation]: checksum },
    },
    type: "Opaque",
    stringData: { [cloudflareTokenKey]: token },
  };
}

interface PreparedToken {
  consumer: TokenConsumer;
  token: string;
  checksum: string;
}

async function prepare(
  root: string,
  environment: Pick<Environment, "name" | "features">,
  consumer: TokenConsumer,
  runner: Runner,
): Promise<PreparedToken> {
  const path = documentPath(root, environment.name, consumer);
  let encrypted: Buffer;
  try {
    encrypted = await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(missingMessage(path, consumer));
    }
    throw error;
  }
  const decrypt = await sopsRunOptions(
    runner,
    {
      environment: environment.name,
      keychain: featureEnabled(environment, keychainSecretReadFlag),
    },
    { capture: true },
  );
  let text: string;
  try {
    text = (
      await runner.run(
        "sops",
        ["--decrypt", "--output-type", "json", path],
        decrypt,
      )
    ).stdout;
  } catch (error) {
    throw new Error(decryptMessage(path, error));
  }
  return {
    consumer,
    token: tokenFromDocument(text, consumer, path),
    checksum: createHash("sha256").update(encrypted).digest("hex"),
  };
}

export interface AppliedCloudflareToken {
  consumer: string;
  namespace: string;
}

export async function applyCloudflareTokens(
  repository: Repository,
  runner: Runner,
): Promise<AppliedCloudflareToken[]> {
  const { environment, root } = repository;
  if (isLocalProvider(environment)) {
    return [];
  }
  const consumers = activeTokenConsumers(environment);
  if (consumers.length === 0) {
    return [];
  }
  const prepared: PreparedToken[] = [];
  for (const consumer of consumers) {
    prepared.push(await prepare(root, environment, consumer, runner));
  }
  await withSecretsRedacted(
    prepared.map(({ token }) => token),
    async () => {
      for (const { consumer, token, checksum } of prepared) {
        await runner.run(
          "kubectl",
          [
            "--context",
            environment.kubeContext,
            "--namespace",
            consumer.namespace,
            "apply",
            "--server-side",
            "--field-manager=kore-tokens",
            "--filename=-",
          ],
          {
            capture: true,
            input: `${JSON.stringify(tokenSecretManifest(consumer, token, checksum))}\n`,
          },
        );
      }
    },
  );
  return prepared.map(({ consumer }) => ({
    consumer: consumer.name,
    namespace: consumer.namespace,
  }));
}
