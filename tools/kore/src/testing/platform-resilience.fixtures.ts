import {
  healthyApplicationOutput,
  healthyDaemonSetOutput,
  healthyWebhookOutput,
} from "./webhook-fixtures.js";

export function healthyGatewayOutput(
  args: readonly string[],
): string | undefined {
  const condition = (type: string) => ({ type, status: "True" });
  if (
    args.includes("jsonpath={.spec.gatewayClassName}") ||
    (args.includes("name") &&
      args.some(
        (arg) =>
          arg === "gateway/kore-gateway" ||
          arg.endsWith("kore-gateway-istio") ||
          arg === "gateway.networking.k8s.io/gateway-name=kore-gateway",
      ))
  ) {
    return "";
  }
  if (args.some((arg) => arg.startsWith("gateway/"))) {
    return JSON.stringify({
      status: {
        conditions: [condition("Accepted"), condition("Programmed")],
        listeners: [{ name: "https", conditions: [condition("ResolvedRefs")] }],
      },
    });
  }
  return args.includes("--selector") &&
    args.some((arg) => arg.includes("gateway"))
    ? JSON.stringify({
        items: [
          { status: { loadBalancer: { ingress: [{ ip: "10.0.0.1" }] } } },
        ],
      })
    : undefined;
}

export function healthyRouteOutput(
  args: readonly string[],
): string | undefined {
  if (!args.some((arg) => arg.startsWith("httproute/"))) {
    return undefined;
  }
  const condition = (type: string) => ({ type, status: "True" });
  return JSON.stringify({
    status: {
      parents: [
        { conditions: [condition("Accepted"), condition("ResolvedRefs")] },
      ],
    },
  });
}

export function healthyOpenbaoOutput(
  args: readonly string[],
): string | undefined {
  const command = args.at(-1) ?? "";
  if (!args.includes("openbao-0")) {
    return undefined;
  }
  if (command.includes("bao status")) {
    return JSON.stringify({ initialized: true, sealed: false });
  }
  return command.includes("audit.log") ? "audit" : undefined;
}

export function healthyXrdOutput(args: readonly string[]): string | undefined {
  if (!args.includes("json")) {
    return undefined;
  }
  if (
    args.some((arg) =>
      arg.startsWith(
        "compositeresourcedefinition.apiextensions.crossplane.io/",
      ),
    )
  ) {
    return JSON.stringify({
      metadata: { generation: 1 },
      spec: { versions: [] },
      status: {
        conditions: [
          { type: "Established", status: "True", observedGeneration: 1 },
        ],
      },
    });
  }
  return args.some((arg) => arg.startsWith("crd/"))
    ? JSON.stringify({ spec: { versions: [] } })
    : undefined;
}

export function healthyClusterOutput(args: readonly string[]): string {
  return (
    healthyApplicationOutput(args) ??
    healthyGatewayOutput(args) ??
    healthyRouteOutput(args) ??
    healthyDaemonSetOutput(args) ??
    healthyWebhookOutput(args) ??
    healthyOpenbaoOutput(args) ??
    healthyXrdOutput(args) ??
    healthyPlacementOutput(args) ??
    "ready"
  );
}

export function healthyPlacementOutput(
  args: readonly string[],
): string | undefined {
  return args.some((arg) =>
    [
      "deployments.apps,services,serviceaccounts",
      "postgresqlinstances.platform.kore.dev",
    ].includes(arg),
  )
    ? JSON.stringify({ items: [] })
    : undefined;
}
