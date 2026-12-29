import { registryPlan, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { koreManagesRegistryAuth, registryNamespace } from "./registry-auth.js";
import { registryTlsSecret } from "./registry-tls.js";

export const argocdNamespace = "argocd";
export const argocdTlsConfigMap = "argocd-tls-certs-cm";
const fieldManager = "kore-argocd-registry-trust";

const singleCertificate =
  /^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----\s*$/;

function missingCa(repository: Repository): Error {
  return new Error(
    `the internal registry's CA is missing (Secret ${registryNamespace}/${registryTlsSecret}, key ca.crt); Argo CD's repository server cannot verify the registry without it, so run \`kore platform up --env ${repository.environment.name}\` once cert-manager has issued it`,
  );
}

function notOneCertificate(repository: Repository): Error {
  return new Error(
    `the internal registry's CA is not exactly one PEM certificate (Secret ${registryNamespace}/${registryTlsSecret}, key ca.crt); nothing is applied to Argo CD. Delete that Secret in context ${repository.environment.kubeContext} so cert-manager reissues it, then run \`kore platform up --env ${repository.environment.name}\``,
  );
}

async function readRegistryCa(
  repository: Repository,
  runner: Runner,
): Promise<string> {
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "--namespace",
      registryNamespace,
      "get",
      "secret",
      registryTlsSecret,
      "--ignore-not-found",
      "--output=jsonpath={.data.ca\\.crt}",
    ],
    { capture: true },
  );
  const encoded = stdout.trim();
  if (encoded === "") {
    throw missingCa(repository);
  }
  const pem = Buffer.from(encoded, "base64").toString("utf8");
  if (!singleCertificate.test(pem)) {
    throw notOneCertificate(repository);
  }
  return pem;
}

export async function ensureArgocdRegistryTrust(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  if (!koreManagesRegistryAuth(repository)) {
    return;
  }
  const ca = await readRegistryCa(repository, runner);
  const host = registryPlan(repository.environment).host;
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
        items: [
          {
            apiVersion: "v1",
            kind: "ConfigMap",
            metadata: { name: argocdTlsConfigMap, namespace: argocdNamespace },
            data: { [host]: ca },
          },
        ],
      }),
    },
  );
}
