import { expect, test } from "vitest";
import { keycloakHostname, loadRepository } from "../../src/config/index.js";
import {
  rendered,
  withoutService,
  withService,
  type Manifest,
} from "./agent-runtime-component-support.js";

const release = "kore-agent-runtime";
const keysAddress =
  "http://keycloak-service.keycloak.svc:8080/realms/platform/protocol/openid-connect/certs";
const githubRanges = [
  "140.82.112.0/20",
  "192.30.252.0/22",
  "185.199.108.0/22",
  "143.55.64.0/20",
];

interface Pod {
  containers: { env: { name: string; value?: string }[] }[];
  volumes: { name: string }[];
}

interface Egress {
  to?: { ipBlock?: { cidr: string } }[];
}

async function nonprod(): Promise<Manifest[]> {
  return rendered(withService(await loadRepository("nonprod")), release);
}

function pod(manifests: Manifest[]): Pod {
  return (
    manifests.find(({ kind }) => kind === "Deployment")!.spec as {
      template: { spec: Pod };
    }
  ).template.spec;
}

function value(manifests: Manifest[], name: string): string | undefined {
  return pod(manifests).containers[0]!.env.find((entry) => entry.name === name)
    ?.value;
}

test("on kore-nonprod the service reads the person client id kore-terminal", async () => {
  expect(value(await nonprod(), "AGENTRUNTIME_PERSON_CLIENTID")).toBe(
    "kore-terminal",
  );
});

test("on kore-nonprod the service takes the realm of its Keycloak host as the issuer, and its keys from the cluster", async () => {
  const repository = await loadRepository("nonprod");
  const manifests = await nonprod();

  expect(value(manifests, "AGENTRUNTIME_CALLERTOKENS_ISSUER")).toBe(
    `https://${keycloakHostname(repository.environment)}/realms/platform`,
  );
  expect(value(manifests, "AGENTRUNTIME_CALLERTOKENS_JWKSETURI")).toBe(
    keysAddress,
  );
});

test("on kore-nonprod the service has no GitHub App setting and no GitHub App secret", async () => {
  const manifests = await nonprod();
  const names = pod(manifests).containers[0]!.env.map(({ name }) => name);

  expect(names.filter((name) => name.includes("GITHUB"))).toEqual([]);
  expect(pod(manifests).volumes.map(({ name }) => name)).not.toContain(
    "github-app",
  );
});

function ipBlockCidrs(manifests: Manifest[]): string[] {
  return egressOf(manifests).flatMap((rule) =>
    (rule.to ?? []).flatMap((peer) =>
      peer.ipBlock ? [peer.ipBlock.cidr] : [],
    ),
  );
}

test("on kore-nonprod the network policy of the service opens 140.82.112.0/20 and none of the other three GitHub ranges", async () => {
  const cidrs = ipBlockCidrs(await nonprod());

  expect(cidrs.filter((cidr) => githubRanges.includes(cidr))).toEqual([
    "140.82.112.0/20",
  ]);
});

async function withoutOverlay(): Promise<Manifest[]> {
  const repository = withService(await loadRepository("nonprod"));

  return rendered(
    {
      ...repository,
      environment: {
        ...repository.environment,
        componentValues: {
          ...repository.environment.componentValues,
          [release]: [],
        },
      },
    },
    release,
    "--set-string",
    `image.digest=sha256:${"a".repeat(64)}`,
    "--set-string",
    "tls.issuer=kore-local-ca",
  );
}

function egressOf(manifests: Manifest[]): Egress[] {
  const policy = manifests.find(({ kind }) => kind === "NetworkPolicy")!;

  return (policy.spec as { egress: Egress[] }).egress;
}

const githubRule = {
  to: [{ ipBlock: { cidr: "140.82.112.0/20" } }],
  ports: [{ protocol: "TCP", port: 443 }],
};

test("on kore-nonprod the egress rules equal those of the default render, plus one rule that opens 140.82.112.0/20 on TCP port 443 and no other port", async () => {
  expect(egressOf(await nonprod())).toEqual([
    ...egressOf(await withoutOverlay()),
    githubRule,
  ]);
});

test("with the ticket-work flag off on kore-nonprod, the service opens none of the four GitHub ranges and its egress equals the default render", async () => {
  const manifests = await rendered(
    withService(await loadRepository("nonprod")),
    release,
    "--set-json",
    'flags={"agent-runtime.ticket-work":false}',
  );

  expect(
    ipBlockCidrs(manifests).filter((cidr) => githubRanges.includes(cidr)),
  ).toEqual([]);
  expect(egressOf(manifests)).toEqual(egressOf(await withoutOverlay()));
});

test("with the service flag off, the person client is not set, and the caller issuer and key set come as a pair", async () => {
  const manifests = await rendered(
    withoutService(await loadRepository("nonprod")),
    release,
  );

  expect(value(manifests, "AGENTRUNTIME_PERSON_CLIENTID")).toBe(undefined);
  expect(value(manifests, "AGENTRUNTIME_CALLERTOKENS_ISSUER")).toBeDefined();
  expect(value(manifests, "AGENTRUNTIME_CALLERTOKENS_JWKSETURI")).toBeDefined();
});
