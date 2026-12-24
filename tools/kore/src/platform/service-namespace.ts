import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

const serviceFlag = "agent-runtime-service";
const service = "kore-agent-runtime";

function manifests(namespace: string): string {
  return `apiVersion: v1
kind: Namespace
metadata:
  name: ${namespace}
  labels:
    istio.io/dataplane-mode: ambient
    pod-security.kubernetes.io/enforce: restricted
---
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
      input: manifests(component.namespace),
    },
  );
}
