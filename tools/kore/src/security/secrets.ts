import { access, readdir } from "node:fs/promises";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import {
  featureEnabled,
  isLocalProvider,
  localUpSkipWithoutIdentityFlag,
  type Repository,
} from "../config/index.js";
import { assertExpectedCluster } from "../cluster/index.js";
import { environmentStatePath, type Runner } from "../runtime/index.js";

export const rotationAnnotation = "platform.kore.dev/rotation-id";
export const rotatedAtAnnotation = "platform.kore.dev/rotated-at";

async function readLocalToken(tokenPath: string): Promise<string> {
  let token: string;
  try {
    token = (await readFile(tokenPath, "utf8")).trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
    token = randomBytes(32).toString("hex");
    try {
      await writeFile(tokenPath, `${token}\n`, {
        encoding: "utf8",
        mode: 0o600,
        flag: "wx",
      });
    } catch (writeError) {
      if ((writeError as NodeJS.ErrnoException).code !== "EEXIST") {
        throw writeError;
      }
      token = (await readFile(tokenPath, "utf8")).trim();
    }
  }
  if (!/^[a-f0-9]{64}$/.test(token)) {
    throw new Error(
      `local API token at ${tokenPath} is invalid; remove it to generate a new token`,
    );
  }
  return token;
}

async function sourceExists(
  repository: Repository,
  runner: Runner,
  namespace: string,
): Promise<boolean> {
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "--namespace",
      namespace,
      "get",
      "secret",
      "reference-app",
      "--ignore-not-found",
      "--output",
      "name",
    ],
    { capture: true },
  );
  return stdout.trim() !== "";
}

async function ensureLocalReferenceSecret(
  repository: Repository,
  runner: Runner,
  namespace: string,
  rotate: boolean,
): Promise<void> {
  if (!rotate && (await sourceExists(repository, runner, namespace))) {
    return;
  }
  const tokenPath = environmentStatePath(
    repository.root,
    repository.environment.name,
    "reference-api-token",
  );
  await mkdir(dirname(tokenPath), { recursive: true, mode: 0o700 });
  let token: string;
  if (rotate) {
    token = randomBytes(32).toString("hex");
    await writeFile(tokenPath, `${token}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
  } else {
    token = await readLocalToken(tokenPath);
  }
  await chmod(tokenPath, 0o600);
  const secret = {
    apiVersion: "v1",
    kind: "Secret",
    metadata: {
      name: "reference-app",
      namespace,
      labels: { "platform.kore.dev/secret-source": "true" },
      annotations: {
        [rotationAnnotation]: randomBytes(8).toString("hex"),
        [rotatedAtAnnotation]: new Date().toISOString(),
      },
    },
    type: "Opaque",
    data: { API_TOKEN: Buffer.from(token).toString("base64") },
  };
  await runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "--namespace",
      namespace,
      "apply",
      "--server-side",
      "--field-manager=kore-secrets",
      "--filename",
      "-",
    ],
    { capture: true, input: `${JSON.stringify(secret)}\n` },
  );
}

function applyArgs(context: string, namespace?: string): string[] {
  return [
    "--context",
    context,
    ...(namespace ? ["--namespace", namespace] : []),
    "apply",
    "--server-side",
    "--field-manager=kore-secrets",
    "--filename",
    "-",
  ];
}

async function ensureSourceNamespace(
  runner: Runner,
  context: string,
  namespace: string,
): Promise<void> {
  const manifest = `apiVersion: v1\nkind: Namespace\nmetadata:\n  name: ${namespace}\n  labels:\n    platform.kore.dev/secret-source: "true"\n`;
  await runner.run("kubectl", applyArgs(context), {
    capture: true,
    input: manifest,
  });
}

function defaultSopsKeyFile(): string {
  const configHome =
    process.platform === "darwin"
      ? join(homedir(), "Library", "Application Support")
      : process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(configHome, "sops", "age", "keys.txt");
}

async function keyFileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function hasAgeIdentity(): Promise<boolean> {
  if (process.env.SOPS_AGE_KEY) {
    return true;
  }
  const keyFile = process.env.SOPS_AGE_KEY_FILE;
  if (keyFile && (await keyFileExists(keyFile))) {
    return true;
  }
  return await keyFileExists(defaultSopsKeyFile());
}

function skippedWithoutIdentity(file: string): string {
  return `skipped: no age identity. ${file} was not decrypted or applied. Set SOPS_AGE_KEY or SOPS_AGE_KEY_FILE to this host's age key file, or put the key at ${defaultSopsKeyFile()}, then rerun kore local up.\n`;
}

async function applyEncryptedSecrets(
  repository: Repository,
  runner: Runner,
  namespace: string,
): Promise<number> {
  const relativeDirectory = join(
    "infra/environments",
    repository.environment.name,
    "secrets",
  );
  const directory = join(repository.root, relativeDirectory);
  const files = (await readdir(directory))
    .filter((file) => file.endsWith(".enc.yaml"))
    .sort();
  const identity =
    !featureEnabled(repository.environment, localUpSkipWithoutIdentityFlag) ||
    (await hasAgeIdentity());
  let applied = 0;
  for (const file of files) {
    if (!identity) {
      process.stderr.write(
        skippedWithoutIdentity(join(relativeDirectory, file)),
      );
      continue;
    }
    const decrypted = await runner.run(
      "sops",
      ["--decrypt", join(directory, file)],
      { capture: true },
    );
    await runner.run(
      "kubectl",
      applyArgs(repository.environment.kubeContext, namespace),
      { capture: true, input: decrypted.stdout },
    );
    applied += 1;
  }
  return applied;
}

async function forceReferenceResync(
  runner: Runner,
  context: string,
): Promise<void> {
  const externalSecret = await runner.run(
    "kubectl",
    [
      "--context",
      context,
      "--namespace",
      "reference",
      "get",
      "externalsecret",
      "reference-app",
      "--ignore-not-found",
      "-o",
      "name",
    ],
    { capture: true },
  );
  if (!externalSecret.stdout.trim()) {
    return;
  }
  await runner.run(
    "kubectl",
    [
      "--context",
      context,
      "--namespace",
      "reference",
      "annotate",
      "externalsecret",
      "reference-app",
      `force-sync=${Date.now()}`,
      "--overwrite",
    ],
    { capture: true },
  );
}

export interface SyncSecretsOptions {
  rotate?: boolean;
  yes?: boolean;
}

export async function syncLocalSecrets(
  repository: Repository,
  runner: Runner,
  options: SyncSecretsOptions = {},
): Promise<number> {
  const rotate = options.rotate === true;
  if (rotate && options.yes !== true) {
    throw new Error(
      "rotating the reference API token replaces the cluster's token; rerun with --rotate --yes, then run kore local up to restart the consumers",
    );
  }
  if (!isLocalProvider(repository.environment)) {
    throw new Error(
      "local SOPS synchronization is only valid for a local k3d environment",
    );
  }
  await assertExpectedCluster(repository, runner);
  const context = repository.environment.kubeContext;
  const namespace = repository.environment.secrets.sourceNamespace;
  await ensureSourceNamespace(runner, context, namespace);
  await ensureLocalReferenceSecret(repository, runner, namespace, rotate);
  const count = await applyEncryptedSecrets(repository, runner, namespace);
  await forceReferenceResync(runner, context);
  return count;
}
