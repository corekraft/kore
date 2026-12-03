import type { Environment } from "../config/index.js";

export const proofDomain = "example.com";

export const proofFlags = [
  "service-listener-sets",
  "external-gateway",
  "external-dns",
] as const;

const routeNamespace = "kore-system";
const gatewayName = "kore-gateway-external";
const listener = "http";

export const proofRoutes = {
  published: {
    name: "external-dns-proof-app",
    hostname: `app.${proofDomain}`,
  },
  outside: {
    name: "external-dns-proof-outside",
    hostname: "app.example.org",
  },
  internal: {
    name: "external-dns-proof-internal",
    hostname: `api.internal.${proofDomain}`,
  },
} as const;

export function throwawayEnvironment(environment: Environment): Environment {
  const features: Record<string, boolean> = { ...environment.features };
  for (const flag of proofFlags) {
    features[flag] = true;
  }
  return {
    ...environment,
    features,
    platform: { ...environment.platform, domain: proofDomain },
  };
}

export function proofRoutesManifest(): string {
  const items = Object.values(proofRoutes).map((route) => ({
    apiVersion: "gateway.networking.k8s.io/v1",
    kind: "HTTPRoute",
    metadata: {
      name: route.name,
      namespace: routeNamespace,
      labels: { "platform.kore.dev/proof": "external-dns" },
    },
    spec: {
      hostnames: [route.hostname],
      parentRefs: [
        {
          group: "gateway.networking.k8s.io",
          kind: "Gateway",
          name: gatewayName,
          namespace: routeNamespace,
          sectionName: listener,
        },
      ],
      rules: [
        {
          filters: [
            {
              type: "RequestRedirect",
              requestRedirect: { scheme: "https", statusCode: 301 },
            },
          ],
        },
      ],
    },
  }));
  return JSON.stringify({ apiVersion: "v1", kind: "List", items });
}

const ownerId = "kore-vps";

function wordsOf(line: string): string[] {
  return line.replace(/["\\]/g, " ").split(/\s+/);
}

function changesName(
  line: string,
  name: string,
  actions: readonly string[],
  type?: string,
): boolean {
  const words = wordsOf(line);
  return words.some(
    (word, index) =>
      actions.includes(word) &&
      words[index + 1] === name &&
      (type === undefined || words[index + 2] === type),
  );
}

export function externalDnsLogProblems(log: string): string[] {
  const lines = log.split("\n");
  const problems: string[] = [];
  const { hostname } = proofRoutes.published;

  const planned = ["CREATE", "UPDATE"];
  const changeTo = (type: string, extra = "") =>
    lines.some(
      (line) =>
        changesName(line, hostname, planned, type) && line.includes(extra),
    );

  if (!changeTo("A")) {
    problems.push(
      `no planned A change for ${hostname}: external-dns's log holds no CREATE or UPDATE of ${hostname} A`,
    );
  }
  if (!changeTo("TXT", `external-dns/owner=${ownerId}`)) {
    problems.push(
      `no ownership TXT for ${hostname}: external-dns's log holds no TXT of ${hostname} with owner ${ownerId} (external-dns/owner=${ownerId})`,
    );
  }

  for (const route of [proofRoutes.outside, proofRoutes.internal]) {
    const changed = lines.some((line) =>
      changesName(line, route.hostname, [...planned, "DELETE"]),
    );
    if (changed) {
      problems.push(
        `external-dns planned a change to ${route.hostname}, which the domain filter or the internal exclusion must keep out`,
      );
    }
  }

  for (const line of lines) {
    const deleted = /\bDELETE\s+(\S+)/.exec(line);
    if (deleted) {
      problems.push(
        `external-dns planned a DELETE of ${deleted[1]}: the policy is upsert-only, so no delete may be planned (ADR 0162)`,
      );
    }
  }

  return problems;
}

const summary =
  "external-dns in local with the inmemory provider: app.example.com planned an A record and its ownership TXT (owner kore-vps); app.example.org and api.internal.example.com planned nothing; no delete was planned. The Cloudflare read-back is not covered here, and a record without an ownership TXT is not covered on the inmemory provider.";

export const flaggedPath = "infra/environments/common/values/external-dns.yaml";

const provenanceFlag = "proof-provenance";

export function flaggedPathFor(
  environment: Pick<Environment, "features">,
): string | undefined {
  return environment.features?.[provenanceFlag] === true
    ? flaggedPath
    : undefined;
}

export function outcomeArgs(
  idea: string,
  evidence: string,
  environment: string,
  path?: string,
): string[] {
  if (idea.trim() === "") {
    throw new Error(
      "the outcome needs an idea: set KORE_EXTERNAL_DNS_IDEA to the idea's number or slug (harness idea list shows them)",
    );
  }
  if (/[\r\n]/.test(evidence) || evidence.includes("<!--")) {
    throw new Error(
      "the outcome's evidence must be one line with no HTML comment, since outcome record refuses it",
    );
  }
  return [
    "outcome",
    "record",
    "--idea",
    idea.trim(),
    "--kind",
    "verification",
    "--source",
    "live-run",
    "--result",
    "confirmed",
    "--flag",
    "external-dns",
    "--environment",
    environment,
    "--evidence",
    evidence,
    "--summary",
    summary,
    ...(path === undefined ? [] : ["--path", path]),
  ];
}
