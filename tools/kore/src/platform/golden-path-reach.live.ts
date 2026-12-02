import type { Runner } from "../runtime/index.js";

export interface GoldenPathReachOptions {
  kubeContext: string;
  namespace: string;
  service: string;
  sharedGateway: { namespace: string; name: string; port: number };
}

export interface GoldenPathReach {
  gateway: { namespace: string; name: string };
  via: "service" | "shared";
  address?: string;
  port: number;
}

interface ServiceDocument {
  spec?: { ports?: { port?: number }[] };
  status?: {
    loadBalancer?: { ingress?: { ip?: string; hostname?: string }[] };
  };
}

export async function goldenPathReach(
  runner: Runner,
  options: GoldenPathReachOptions,
): Promise<GoldenPathReach> {
  const { kubeContext, namespace, service } = options;
  const subject = `the golden-path Service ${namespace}/${service} on context ${kubeContext}`;
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      kubeContext,
      "--namespace",
      namespace,
      "get",
      "service",
      service,
      "--ignore-not-found",
      "--output",
      "json",
    ],
    { capture: true },
  );
  if (stdout.trim() === "") {
    return sharedReach(runner, options, subject);
  }
  const parsed = JSON.parse(stdout) as ServiceDocument;
  const gateway = { namespace, name: service };
  const published = parsed.status?.loadBalancer?.ingress?.[0];
  const address = published?.ip ?? published?.hostname;
  if (address === undefined) {
    throw new Error(
      `${subject} has no published address (status.loadBalancer.ingress is empty), so the host cannot reach its Gateway; the reference routes at kore.internal are unaffected; the shared Gateway attach (#1211) publishes the address`,
    );
  }
  const port = parsed.spec?.ports?.[0]?.port;
  if (port === undefined) {
    throw new Error(
      `${subject} declares no port, so there is nothing to reach at ${address}; check the delivered chart's Service`,
    );
  }
  return { gateway, via: "service", address, port };
}

async function sharedReach(
  runner: Runner,
  options: GoldenPathReachOptions,
  subject: string,
): Promise<GoldenPathReach> {
  const { kubeContext, namespace, service, sharedGateway } = options;
  const route = `${service}-shared`;
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      kubeContext,
      "--namespace",
      namespace,
      "get",
      "httproute",
      route,
      "--ignore-not-found",
      "--output",
      "name",
    ],
    { capture: true },
  );
  if (stdout.trim() === "") {
    throw new Error(
      `${subject} has no Gateway of its own, and its HTTPRoute ${route} is absent from ${namespace}, so the shared Gateway ${sharedGateway.namespace}/${sharedGateway.name} has no route to the host; deliver the service with platform-shared-gateway on (ADR 0134)`,
    );
  }
  return {
    gateway: { namespace: sharedGateway.namespace, name: sharedGateway.name },
    via: "shared",
    port: sharedGateway.port,
  };
}
