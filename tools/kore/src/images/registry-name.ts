import { lookup } from "node:dns/promises";
import {
  registryByName,
  registryHostname,
  type Environment,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { registryNamespace } from "./registry-auth.js";
import { registryRequest } from "./registry-https.js";
import { loadRegistryCa } from "./registry-tls.js";

const missingNameCode = "ERR_TLS_CERT_ALTNAME_INVALID";

interface NameFailure {
  problem: string;
  code?: string;
}

export const forwardAddress = "127.0.0.1:30500";

export function hostRegistryAddress(environment: Environment): string {
  return environment.provider === "k3d" || registryByName(environment)
    ? registryHostname(environment)
    : forwardAddress;
}

function codeOf(error: unknown): string | undefined {
  const code = (error as NodeJS.ErrnoException).code;
  return typeof code === "string" ? code : undefined;
}

const routeHint =
  "check that TLSRoute oci-registry in kore-registry is Accepted by the listener tls-registry on kore-system/kore-gateway";

function requestProblem(
  repository: Repository,
  name: string,
  code: string,
): string | undefined {
  const { environment } = repository;
  const platformUp = `run \`kore platform up --env ${environment.name}\``;
  switch (code) {
    case "ECONNREFUSED":
      return `nothing answers ${name} on port 443 (${code}); turn on platform-dns, which publishes the 443 mapping, and recreate a local cluster created without it with \`kore local down --prune\`, then \`kore local up\``;
    case missingNameCode:
      return `the registry's certificate does not carry ${name} (${code}); cert-manager reissues it once registry-by-name is on, and \`kore local up\` restarts the registry proxy to serve it`;
    case "UNABLE_TO_VERIFY_LEAF_SIGNATURE":
    case "SELF_SIGNED_CERT_IN_CHAIN":
    case "DEPTH_ZERO_SELF_SIGNED_CERT":
      return `${name} is answered with a certificate the registry's CA did not issue (${code}), so the shared Gateway does not pass it through to the registry; ${routeHint}, and ${platformUp}`;
    case "ECONNRESET":
    case "ETIMEDOUT":
      return `${name} is answered with a connection that closes (${code}), so the shared Gateway holds no route for it; ${routeHint}, and ${platformUp}`;
    default:
      return undefined;
  }
}

async function nameFailure(
  repository: Repository,
  runner: Runner,
): Promise<NameFailure | undefined> {
  const { environment } = repository;
  if (!registryByName(environment)) {
    return undefined;
  }
  const name = registryHostname(environment);
  const ca = await loadRegistryCa(repository, runner);
  try {
    await lookup(name);
  } catch (error) {
    const code = codeOf(error);
    if (code === undefined) {
      throw error;
    }
    return {
      problem: `${name} does not resolve (${code}); turn on platform-dns, run \`kore dns install --environment ${environment.name}\`, then \`kore local up\` so the platform DNS answers it`,
    };
  }
  try {
    const { status } = await registryRequest(
      "GET",
      `https://${name}/v2/`,
      {},
      ca,
    );
    return status === 200 || status === 401
      ? undefined
      : {
          problem: `${name} answered /v2/ with HTTP ${status}, not the registry's 200 or 401; something other than the registry answers the name`,
        };
  } catch (error) {
    const code = codeOf(error);
    const problem =
      code === undefined ? undefined : requestProblem(repository, name, code);
    if (code === undefined || problem === undefined) {
      throw error;
    }
    return { problem, code };
  }
}

export async function registryNameProblem(
  repository: Repository,
  runner: Runner,
): Promise<string | undefined> {
  return (await nameFailure(repository, runner))?.problem;
}

async function restartRegistryProxy(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  const kubectl = (...args: string[]): string[] => [
    "--context",
    repository.environment.kubeContext,
    "--namespace",
    registryNamespace,
    ...args,
  ];
  await runner.run(
    "kubectl",
    kubectl("rollout", "restart", "deployment/oci-registry"),
  );
  try {
    await runner.run(
      "kubectl",
      kubectl("rollout", "status", "deployment/oci-registry", "--timeout=2m"),
    );
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    const output = error.result.stderr.trim() || error.result.stdout.trim();
    const { kubeContext } = repository.environment;
    throw new Error(
      `deployment/oci-registry in ${registryNamespace} on context ${kubeContext} did not finish rolling out within 2m after the restart (${output}). The likely cause is that the new registry pod is not Ready; inspect it with \`kubectl --context ${kubeContext} --namespace ${registryNamespace} describe pod -l app.kubernetes.io/name=oci-registry\`, then run \`kore local up\` again`,
      { cause: error },
    );
  }
}

export async function ensureRegistryName(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  const failure = await nameFailure(repository, runner);
  if (failure === undefined) {
    return;
  }
  if (failure.code !== missingNameCode) {
    throw new Error(failure.problem);
  }
  await restartRegistryProxy(repository, runner);
  const again = await nameFailure(repository, runner);
  if (again === undefined) {
    return;
  }
  throw new Error(
    again.code === missingNameCode
      ? `${registryHostname(repository.environment)} is still missing from the registry's certificate after the registry proxy restarted (${missingNameCode}); the proxy serves the certificate it read, so check that Certificate oci-registry-tls in ${registryNamespace} is Ready on context ${repository.environment.kubeContext}, then run \`kore local up\` again`
      : again.problem,
  );
}
