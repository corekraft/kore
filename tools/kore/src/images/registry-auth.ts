import { createHash, randomBytes } from "node:crypto";
import { registryPlan, type Repository } from "../config/index.js";
import { withKnownSecrets, type Runner } from "../runtime/index.js";

export const registryNamespace = "kore-registry";
export const registryCredentialsSecret = "oci-registry-credentials";
export const registryHtpasswdSecret = "oci-registry-auth";
export const registryPullSecretName = "kore-registry-read";
const fieldManager = "kore-registry-auth";

export type RegistryRole = "push" | "read";

export interface RegistryCredential {
  username: string;
  password: string;
}

const usernames: Record<RegistryRole, string> = {
  push: "kore-push",
  read: "kore-read",
};

const encode = (value: string): string =>
  Buffer.from(value, "utf8").toString("base64");
const decode = (value: string | undefined): string =>
  Buffer.from(value ?? "", "base64").toString("utf8");

export type RegistryCredentials = Record<RegistryRole, RegistryCredential>;
type Credentials = RegistryCredentials;

export function generated(readUsername: string = usernames.read): Credentials {
  const credential = (role: RegistryRole): RegistryCredential => ({
    username: role === "read" ? readUsername : usernames[role],
    password: randomBytes(32).toString("base64url"),
  });
  return { push: credential("push"), read: credential("read") };
}

function parsed(stdout: string): Credentials | undefined {
  if (stdout.trim() === "") {
    return undefined;
  }
  const data = (JSON.parse(stdout) as { data?: Record<string, string> }).data;
  const credentials: Credentials = {
    push: {
      username: decode(data?.["push-username"]),
      password: decode(data?.["push-password"]),
    },
    read: {
      username: decode(data?.["read-username"]),
      password: decode(data?.["read-password"]),
    },
  };
  const complete = Object.values(credentials).every(
    (credential) => credential.username !== "" && credential.password !== "",
  );
  return complete ? credentials : undefined;
}

function secretArgs(kubeContext: string): string[] {
  return [
    "--context",
    kubeContext,
    "--namespace",
    registryNamespace,
    "get",
    "secret",
    registryCredentialsSecret,
    "--ignore-not-found",
    "--output=json",
  ];
}

export async function existingCredentials(
  repository: Repository,
  runner: Runner,
): Promise<Credentials | undefined> {
  const { stdout } = await runner.run(
    "kubectl",
    secretArgs(repository.environment.kubeContext),
    { capture: true },
  );
  return parsed(stdout);
}

export function htpasswdLine(credential: RegistryCredential): string {
  const digest = createHash("sha1")
    .update(credential.password)
    .digest("base64");
  return `${credential.username}:{SHA}${digest}`;
}

function metadata(name: string): Record<string, unknown> {
  return {
    name,
    namespace: registryNamespace,
    labels: { "app.kubernetes.io/managed-by": fieldManager },
  };
}

function manifests(
  credentials: Credentials,
  retainedHtpasswdLines: readonly string[],
): unknown[] {
  return [
    {
      apiVersion: "v1",
      kind: "Namespace",
      metadata: { name: registryNamespace },
    },
    {
      apiVersion: "v1",
      kind: "Secret",
      metadata: metadata(registryCredentialsSecret),
      type: "Opaque",
      data: {
        "push-username": encode(credentials.push.username),
        "push-password": encode(credentials.push.password),
        "read-username": encode(credentials.read.username),
        "read-password": encode(credentials.read.password),
      },
    },
    {
      apiVersion: "v1",
      kind: "Secret",
      metadata: metadata(registryHtpasswdSecret),
      type: "Opaque",
      data: {
        htpasswd: encode(
          [
            htpasswdLine(credentials.push),
            htpasswdLine(credentials.read),
            ...retainedHtpasswdLines,
          ].join("\n") + "\n",
        ),
      },
    },
  ];
}

export async function ensureRegistryAuth(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  await applyRegistryCredentials(
    repository,
    runner,
    (await existingCredentials(repository, runner)) ?? generated(),
  );
}

export async function applyRegistryCredentials(
  repository: Repository,
  runner: Runner,
  credentials: Credentials,
  retainedHtpasswdLines: readonly string[] = [],
): Promise<void> {
  await runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "apply",
      "--server-side",
      `--field-manager=${fieldManager}`,
      "--force-conflicts",
      "--filename=-",
    ],
    {
      capture: true,
      input: JSON.stringify({
        apiVersion: "v1",
        kind: "List",
        items: manifests(credentials, retainedHtpasswdLines),
      }),
    },
  );
}

export async function loadRegistryCredential(
  repository: Repository,
  runner: Runner,
  role: RegistryRole,
): Promise<RegistryCredential> {
  const credentials = await existingCredentials(repository, runner);
  if (credentials === undefined) {
    throw new Error(
      `registry credentials Secret ${registryNamespace}/${registryCredentialsSecret} is missing or incomplete; run \`kore platform up --env ${repository.environment.name}\` to create it`,
    );
  }
  return credentials[role];
}

export function registryPullSecret(
  address: string,
  credential: RegistryCredential,
  namespace: string,
): unknown {
  const auth = encode(`${credential.username}:${credential.password}`);
  return {
    apiVersion: "v1",
    kind: "Secret",
    metadata: {
      name: registryPullSecretName,
      namespace,
      labels: { "app.kubernetes.io/managed-by": "kore-app" },
    },
    type: "kubernetes.io/dockerconfigjson",
    data: {
      ".dockerconfigjson": encode(
        JSON.stringify({
          auths: {
            [address]: {
              username: credential.username,
              password: credential.password,
              auth,
            },
          },
        }),
      ),
    },
  };
}

export function registryAddress(repository: Repository): string {
  return registryPlan(repository.environment).address;
}

export function koreManagesRegistryAuth(repository: Repository): boolean {
  return registryPlan(repository.environment).clusterIP !== undefined;
}

export async function withSecretsRedacted<T>(
  secrets: readonly string[],
  operation: () => Promise<T>,
): Promise<T> {
  try {
    return await withKnownSecrets(secrets, operation);
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error;
    }
    const redact = (text: string) =>
      secrets
        .filter((secret) => secret !== "")
        .reduce((out, secret) => out.replaceAll(secret, "[REDACTED]"), text);
    error.message = redact(error.message);
    if (error.stack) {
      error.stack = redact(error.stack);
    }
    throw error;
  }
}
