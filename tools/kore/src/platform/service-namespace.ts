import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

const serviceFlag = "agent-runtime-service";
const service = "kore-agent-runtime";

function manifests(repository: Repository, namespace: string): string {
  const sharedGateway = featureEnabled(
    repository.environment,
    "platform-shared-gateway",
  )
    ? '    platform.kore.dev/shared-gateway: "true"\n'
    : "";
  return `apiVersion: v1
kind: Namespace
metadata:
  name: ${namespace}
  labels:
    istio.io/dataplane-mode: ambient
    policy.sigstore.dev/include: "true"
    pod-security.kubernetes.io/enforce: restricted
${sharedGateway}---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: ${namespace}
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
`;
}

export async function ensureServiceNamespace(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  if (!featureEnabled(repository.environment, serviceFlag)) {
    return;
  }
  const component = repository.catalog.components.find(
    ({ name }) => name === service,
  );
  if (!component) {
    throw new Error(
      `No component named ${service}. Add it to infra/catalog/components.yaml, or turn the flag ${serviceFlag} off.`,
    );
  }
  await runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "apply",
      "--server-side",
      "--field-manager=kore-platform",
      "--filename",
      "-",
    ],
    {
      capture: true,
      input: manifests(repository, component.namespace),
    },
  );
}
