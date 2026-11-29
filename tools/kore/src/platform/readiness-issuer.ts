import { isLocalProvider, type Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import {
  foreignCertificateFailure,
  foreignCertificatePrefix,
} from "./foreign-certificate.js";

export { foreignCertificateResources } from "./foreign-certificate.js";

// cert-manager keeps ClusterIssuer CA Secrets in its cluster resource namespace.
const CA_SECRET_NAMESPACE = "cert-manager";
const NOT_FOUND = /NotFound|not found/i;

/**
 * Throws the named failure of a foreign name's Certificate whose wait failed, its cause and
 * the owner's fix in place of a bare timeout (ADR 0157, issue 1678). Any failed wait on a
 * foreign Certificate counts as unproven, never matched on kubectl's text: `platform up`
 * waits with capture off, so its error carries none. Returns for a platform Certificate, and
 * when the challenge cannot be read either because a command failed (an unreachable
 * cluster), so the caller rethrows the wait's own error as it was. Any other error, a
 * programming error included, is rethrown.
 */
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

/** The actionable fix for a missing issuer, CA Secret, or issued TLS Secret. */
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

/**
 * Read-only preflight for a Certificate: fails with the remedy when its
 * ClusterIssuer or the issuer's CA Secret is absent, instead of letting the
 * Ready wait time out.
 */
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
