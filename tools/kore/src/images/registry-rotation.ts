import { randomBytes } from "node:crypto";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  applyRegistryCredentials,
  existingCredentials,
  generated,
  htpasswdLine,
  koreManagesRegistryAuth,
  registryAddress,
  registryHtpasswdSecret,
  registryNamespace,
  registryPullSecret,
  withSecretsRedacted,
} from "./registry-auth.js";
import type { RegistryCredentials } from "./registry-auth.js";

const enrollmentLabel = "policy.sigstore.dev/include=true";
const htpasswdPath = "/etc/nginx/auth/htpasswd";

export interface RotationOptions {
  yes: boolean;
  attempts?: number;
  sleep?: (milliseconds: number) => Promise<void>;
}

export interface RotationResult {
  namespaces: string[];
}

function kubectl(repository: Repository, ...args: string[]): string[] {
  return ["--context", repository.environment.kubeContext, ...args];
}

async function currentHtpasswdLines(
  repository: Repository,
  runner: Runner,
): Promise<string[]> {
  const { stdout } = await runner.run(
    "kubectl",
    kubectl(
      repository,
      "--namespace",
      registryNamespace,
      "get",
      "secret",
      registryHtpasswdSecret,
      "--ignore-not-found",
      "--output=json",
    ),
    { capture: true },
  );
  if (stdout.trim() === "") {
    return [];
  }
  const data = (JSON.parse(stdout) as { data?: Record<string, string> }).data;
  return Buffer.from(data?.["htpasswd"] ?? "", "base64")
    .toString("utf8")
    .split("\n")
    .filter((line) => line !== "");
}

async function enrolledNamespaces(
  repository: Repository,
  runner: Runner,
): Promise<string[]> {
  const { stdout } = await runner.run(
    "kubectl",
    kubectl(
      repository,
      "get",
      "namespaces",
      "--selector",
      enrollmentLabel,
      "--output=jsonpath={.items[*].metadata.name}",
    ),
    { capture: true },
  );
  return stdout.split(/\s+/).filter((name) => name !== "");
}

async function waitForProxy(
  repository: Repository,
  runner: Runner,
  expected: readonly string[],
  options: RotationOptions,
): Promise<void> {
  const attempts = options.attempts ?? 40;
  const sleep =
    options.sleep ??
    (async (ms) => await new Promise((r) => setTimeout(r, ms)));
  const want = [...expected].sort().join("\n");
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const { stdout } = await runner.run(
      "kubectl",
      kubectl(
        repository,
        "--namespace",
        registryNamespace,
        "exec",
        "deployment/oci-registry",
        "--container=proxy",
        "--",
        "cat",
        htpasswdPath,
      ),
      { capture: true },
    );
    const have = stdout
      .split("\n")
      .filter((line) => line !== "")
      .sort()
      .join("\n");
    if (have === want) {
      return;
    }
    if (attempt < attempts) {
      await sleep(5000);
    }
  }
  throw new Error(
    `the registry proxy did not serve the new credentials after ${attempts} checks (it reads ${htpasswdPath} from the ${registryHtpasswdSecret} Secret, which the kubelet syncs into the pod); no pull Secret was changed. Check the oci-registry pod is Ready, then rerun \`kore registry rotate-credentials --yes\`, which is safe to repeat`,
  );
}

async function applyPullSecret(
  repository: Repository,
  runner: Runner,
  namespace: string,
  credentials: RegistryCredentials,
): Promise<void> {
  await runner.run(
    "kubectl",
    kubectl(
      repository,
      "apply",
      "--server-side",
      "--field-manager=kore-app",
      "--force-conflicts",
      "--filename=-",
    ),
    {
      capture: true,
      input: JSON.stringify({
        apiVersion: "v1",
        kind: "List",
        items: [
          registryPullSecret(
            registryAddress(repository),
            credentials.read,
            namespace,
          ),
        ],
      }),
    },
  );
}

export async function rotateRegistryCredentials(
  repository: Repository,
  runner: Runner,
  options: RotationOptions,
): Promise<RotationResult> {
  if (!options.yes) {
    throw new Error(
      "rotating the registry credentials invalidates every credential issued so far and requires --yes",
    );
  }
  if (!koreManagesRegistryAuth(repository)) {
    throw new Error(
      `environment ${repository.environment.name} uses an external registry whose credentials the provider owns; rotate them there`,
    );
  }
  const previous = await existingCredentials(repository, runner);
  if (previous === undefined) {
    throw new Error(
      `registry credentials Secret ${registryNamespace}/oci-registry-credentials is missing or incomplete; run \`kore platform up --env ${repository.environment.name}\` to create it`,
    );
  }
  const next = generated(`kore-read-${randomBytes(4).toString("hex")}`);
  const secrets = [
    previous.push.password,
    previous.read.password,
    next.push.password,
    next.read.password,
  ];
  return await withSecretsRedacted(secrets, async () => {
    const retained = [
      ...new Set([
        htpasswdLine(previous.read),
        ...(await currentHtpasswdLines(repository, runner)).filter((line) =>
          line.startsWith("kore-read"),
        ),
      ]),
    ].filter((line) => !line.startsWith(`${next.read.username}:`));
    await applyRegistryCredentials(repository, runner, next, retained);
    await waitForProxy(
      repository,
      runner,
      [htpasswdLine(next.push), htpasswdLine(next.read), ...retained],
      options,
    );
    const namespaces = await enrolledNamespaces(repository, runner);
    for (const namespace of namespaces) {
      await applyPullSecret(repository, runner, namespace, next);
    }
    await applyRegistryCredentials(repository, runner, next);
    await waitForProxy(
      repository,
      runner,
      [htpasswdLine(next.push), htpasswdLine(next.read)],
      options,
    );
    return { namespaces };
  });
}
