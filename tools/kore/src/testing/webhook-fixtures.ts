import { registryTlsSecret } from "./registry-tls-fixtures.js";
import { CommandError, type Runner } from "../runtime/index.js";

const localKubeContext = "k3d-kore-local";

const runsInLocal = [
  "metrics-server",
  "kore-platform-apis",
  "argocd",
  "kore-config-delivery",
  "kore-golden-path-delivery",
  "kore-platform-dns",
];

const gatedOffReleases = [
  "sealed-secrets",
  "agentgateway",
  "agentgateway-crds",
  "kore-event-push-target",
  "kore-service-probes",
  "kore-canary-prober",
  "kore-image-digest-check",
  "kore-agent-sandbox-runtime-classes",
  "kore-agent-substrate-pools",
  "kore-agent-substrate-signer",
  "kore-agent-substrate-crds",
  "kore-agent-substrate",
  "kore-agent-runtime",
  "kore-agent-runtime-certificate",
  "kore-grants-certificate",
  "external-dns",
  "openbao",
  "kore-openbao-listener-certificate",
  "metrics-server",
  "argocd",
  "keycloak-operator",
  "keycloak-provider",
  "kore-platform-keycloak",
  "kore-platform-canary",
  "kore-service-observability",
  "kore-platform-backstage",
  "kore-platform-dns",
  "kore-platform-apis",
  "kore-golden-path-delivery",
  "kore-config-delivery",
  "kore-policy-sync",
  "kore-hostname-ownership-templates",
  "kore-hostname-ownership",
  "kore-hostname-ownership-listener-sets-templates",
  "kore-hostname-ownership-listener-sets",
  "kore-external-gateway-admission-templates",
  "kore-external-gateway-admission",
  "kore-workload-defaults-templates",
  "kore-workload-defaults",
  "kore-pvc-ownership-templates",
  "kore-pvc-ownership",
  "kore-otlp-route",
  "kore-signin-test-user",
];

export function gatedOffReleaseAbsent(
  command: string,
  args: readonly string[],
): void {
  const release = args[1] ?? "";
  const runsHere =
    runsInLocal.includes(release) && args.includes(localKubeContext);
  if (
    command === "helm" &&
    args[0] === "status" &&
    gatedOffReleases.includes(release) &&
    !runsHere
  ) {
    throw new CommandError(command, args, {
      stdout: "",
      stderr: "Error: release: not found",
      code: 1,
    });
  }
}

export function healthyWebhookOutput(
  args: readonly string[],
): string | undefined {
  if (args.some((arg) => arg.includes("availableReplicas"))) {
    return "available";
  }
  return args.some((arg) =>
    /^(validating|mutating)webhookconfiguration\//.test(arg),
  )
    ? '{"webhooks":[]}'
    : undefined;
}

export function healthyDaemonSetOutput(
  args: readonly string[],
): string | undefined {
  return args.some((arg) => arg.startsWith("daemonset/")) &&
    args.includes("jsonpath={.status}")
    ? JSON.stringify({
        desiredNumberScheduled: 1,
        numberReady: 1,
        updatedNumberScheduled: 1,
      })
    : undefined;
}

export function healthyApplicationOutput(
  args: readonly string[],
): string | undefined {
  return args.includes("applications.argoproj.io")
    ? JSON.stringify({ items: [] })
    : undefined;
}

export function withHealthyWebhooks(runner: Runner): Runner {
  return {
    async run(command, args, options) {
      gatedOffReleaseAbsent(command, args);
      const trust = args.includes("oci-registry-tls")
        ? registryTlsSecret
        : undefined;
      const output =
        command === "kubectl"
          ? (trust ??
            healthyWebhookOutput(args) ??
            healthyDaemonSetOutput(args))
          : undefined;
      return output === undefined
        ? runner.run(command, args, options)
        : { stdout: output, stderr: "", code: 0 };
    },
  };
}
