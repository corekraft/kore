import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

export interface Fixture {
  gateway: "internal" | "external";
  internal: string;
  public: string[];
}

export const run = promisify(execFile);
export const chart = "infra/charts/golden-path-workload";
export const goldens = "tools/kore/integration/config/fixtures";
export const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
export const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

export const images = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];
export const goldenIngress = [
  "--set",
  "ingress.host=auth.acme.kore.internal",
  "--set",
  "ingress.gatewayClassName=agentgateway",
];
export const ownGateway = ["--set", "ingress.issuer=kore-local-ca"];
export const sharedGateway = [
  "--set",
  "ingress.sharedGateway.name=kore-shared",
  "--set",
  "ingress.sharedGateway.namespace=kore-system",
  "--set",
  "ingress.sharedGateway.domain=acme.kore.internal",
];
export const workload = [
  ...images,
  "--set",
  "ingress.host=auth.acme.example.com",
  "--set",
  "ingress.gatewayClassName=agentgateway",
];

export const flagOn = [
  "--set-json",
  'features={"service-listener-sets":true}',
  "--namespace",
  "acme",
];
export const flagOff = [
  "--set-json",
  'features={"service-listener-sets":false}',
];
export const gateways = [
  "--set",
  "ingress.internalGateway.name=kore-gateway",
  "--set",
  "ingress.internalGateway.namespace=kore-system",
  "--set",
  "ingress.externalGateway.name=kore-gateway-external",
  "--set",
  "ingress.externalGateway.namespace=kore-system",
  "--set",
  "ingress.internalListenerSet.namespace=acme",
];

export const internalRecord: Fixture = {
  gateway: "internal",
  internal: "auth.acme.example.com",
  public: [],
};
export const externalDefault: Fixture = {
  gateway: "external",
  internal: "auth.acme.internal.example.com",
  public: ["auth.acme.example.com"],
};
export const externalList: Fixture = {
  gateway: "external",
  internal: "auth.acme.internal.example.com",
  public: ["login.example.com", "shop.example.com"],
};

export function namesArgs(input: Fixture): string[] {
  return [
    "--set",
    `ingress.gateway=${input.gateway}`,
    "--set-json",
    `ingress.names=${JSON.stringify({
      internal: input.internal,
      public: input.public,
    })}`,
  ];
}

export async function render(...set: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, chart),
    ...set,
  ]);
  return stdout;
}

export async function golden(name: string): Promise<string> {
  return readFile(join(await findRoot(), goldens, name), "utf8");
}

export const withoutSourceHeaders = (stdout: string) =>
  stdout.replace(/^# Source: .*\n/gm, "").trimEnd();

export const documents = (stdout: string) =>
  stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));

export const ofKind = (stdout: string, kind: string) =>
  documents(stdout).filter((doc) =>
    new RegExp(`^kind: ${kind}$`, "m").test(doc),
  );

export const withoutSetting = (args: string[], prefix: string): string[] => {
  const kept: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (
      (args[i] === "--set" || args[i] === "--set-json") &&
      args[i + 1]?.startsWith(prefix)
    ) {
      i++;
      continue;
    }
    kept.push(args[i]!);
  }
  return kept;
};

export const platformRecord: Fixture = {
  gateway: "internal",
  internal: "auth.platform.kore.internal",
  public: [],
};
