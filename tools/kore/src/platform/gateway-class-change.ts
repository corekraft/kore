import {
  featureEnabled,
  gatewayClassChangeFlag,
  gatewayClassName,
  type Component,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { pollUntil } from "./readiness-poll.js";

const OWNER = "kore-platform-config";
const GATEWAY = "gateway/kore-gateway";

const PROXY_QUERIES = [
  ["deployment/kore-gateway-istio"],
  ["service/kore-gateway-istio"],
  [
    "deployment,service",
    "--selector",
    "gateway.networking.k8s.io/gateway-name=kore-gateway",
  ],
];

async function names(
  runner: Runner,
  base: string[],
  args: string[],
): Promise<string[]> {
  const { stdout } = await runner.run(
    "kubectl",
    [...base, "get", ...args, "--ignore-not-found", "--output", "name"],
    { capture: true },
  );
  return stdout.split("\n").filter((line) => line.trim() !== "");
}

export async function releaseGatewayClassChange(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  if (
    component.name !== OWNER ||
    !featureEnabled(repository.environment, gatewayClassChangeFlag)
  ) {
    return;
  }
  const base = [
    "--context",
    repository.environment.kubeContext,
    "--namespace",
    component.namespace,
  ];
  const desired = gatewayClassName(repository.environment);
  const { stdout } = await runner.run(
    "kubectl",
    [
      ...base,
      "get",
      GATEWAY,
      "--ignore-not-found",
      "--output",
      "jsonpath={.spec.gatewayClassName}",
    ],
    { capture: true },
  );
  const current = stdout.trim();
  if (current === desired) {
    return;
  }
  if (current !== "") {
    process.stderr.write(
      `${GATEWAY} is being deleted and recreated for the class change from ${current} to ${desired}; ingress has a brief outage\n`,
    );
    await runner.run(
      "kubectl",
      [...base, "delete", GATEWAY, "--ignore-not-found"],
      { capture: true },
    );
  }
  await pollUntil(component.timeout, async () => {
    for (const query of [[GATEWAY], ...PROXY_QUERIES]) {
      const [left] = await names(runner, base, query);
      if (left !== undefined) {
        return `Gateway kore-gateway is being handed to ${desired} but ${left} still exists in ${component.namespace}; Kubernetes has not garbage-collected the old proxy. Check it with: kubectl ${base.join(" ")} get deployment,service`;
      }
    }
    return undefined;
  });
}
