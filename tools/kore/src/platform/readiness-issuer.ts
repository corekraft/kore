import { isLocalProvider, type Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import {
  foreignCertificateFailure,
  foreignCertificatePrefix,
} from "./foreign-certificate.js";

export { foreignCertificateResources } from "./foreign-certificate.js";
export { suborgListenerCertificates } from "./suborg-listeners.js";

const CA_SECRET_NAMESPACE = "cert-manager";
const NOT_FOUND = /NotFound|not found/i;

export async function namedForeignFailure(
  context: {
    repository: Pick<Repository, "foreignNames">;
    runner: Runner;
    base: string[];
  },
  resource: string,
): Promise<void> {
  if (!resource.startsWith(foreignCertificatePrefix)) {
    return;
  }
  let named: string;
  try {
    named = await foreignCertificateFailure(
      context.runner,
      context.base,
      resource,
      context.repository.foreignNames ?? [],
    );
  } catch (error) {
    if (error instanceof CommandError) {
      return;
    }
    throw error;
  }
  throw new Error(named);
}

export function trustRemedy(repository: Repository): string {
  return isLocalProvider(repository.environment)
    ? `Run: kore trust install --environment ${repository.environment.name}`
    : "Create the ClusterIssuer and its CA Secret for this environment";
}

async function readOrMissing(
  runner: Runner,
  args: string[],
): Promise<string | undefined> {
  try {
    return (await runner.run("kubectl", args, { capture: true })).stdout.trim();
  } catch (error) {
    if (error instanceof Error && NOT_FOUND.test(error.message)) {
      return undefined;
    }
    throw error;
  }
}

export async function assertIssuerReady(
  repository: Repository,
  runner: Runner,
  base: string[],
  resource: string,
): Promise<void> {
  const context = ["--context", repository.environment.kubeContext];
  const ref = (
    await runner.run(
      "kubectl",
      [
        ...base,
        "get",
        resource,
        "--output",
        "jsonpath={.spec.issuerRef.kind}/{.spec.issuerRef.name}",
      ],
      { capture: true },
    )
  ).stdout.trim();
  const [kind, name] = ref.split("/");
  if (kind !== "ClusterIssuer" || !name) {
    return;
  }
  const secretName = await readOrMissing(runner, [
    ...context,
    "get",
    `clusterissuer/${name}`,
    "--output",
    "jsonpath={.spec.ca.secretName}",
  ]);
  if (secretName === undefined) {
    throw new Error(
      `ClusterIssuer ${name} is missing, so ${resource} cannot be issued. ${trustRemedy(repository)}`,
    );
  }
  if (!secretName) {
    return;
  }
  const secret = await readOrMissing(runner, [
    ...context,
    "--namespace",
    CA_SECRET_NAMESPACE,
    "get",
    `secret/${secretName}`,
    "--output",
    "name",
  ]);
  if (secret === undefined) {
    throw new Error(
      `CA Secret ${CA_SECRET_NAMESPACE}/${secretName} for ClusterIssuer ${name} is missing. ${trustRemedy(repository)}`,
    );
  }
}
