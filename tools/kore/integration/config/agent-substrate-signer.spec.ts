import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const signers = [
  "servicedns.podcert.ate.dev",
  "podidentity.podcert.ate.dev",
  "postgres.podcert.ate.dev",
];

interface Manifest {
  kind: string;
  metadata: { namespace?: string };
  spec?: unknown;
  rules?: Rule[];
}

interface Rule {
  resources?: string[];
  resourceNames?: string[];
  verbs: string[];
}

async function rendered(values: string[] = []): Promise<Manifest[]> {
  const { stdout } = await run("helm", [
    "template",
    "signer",
    join(await findRoot(), "infra/charts/platform-substrate-signer"),
    ...values.flatMap((value) => ["--set", value]),
  ]);
  return parseAllDocuments(stdout).map(
    (document) => document.toJS() as Manifest,
  );
}

async function rulesFor(resource: string): Promise<Rule[]> {
  return (await rendered())
    .filter(({ kind }) => kind === "ClusterRole")
    .flatMap(({ rules }) => rules!)
    .filter(({ resources }) => resources!.includes(resource));
}

const signerRules = () => rulesFor("signers");

async function mayOnBundle(verb: string, name: string): Promise<boolean> {
  return (await rulesFor("clustertrustbundles")).some(
    ({ verbs, resourceNames }) =>
      verbs.includes(verb) && (!resourceNames || resourceNames.includes(name)),
  );
}

async function may(verb: string, signer: string): Promise<boolean> {
  const domain = signer.split("/")[0];
  return (await signerRules()).some(
    ({ verbs, resourceNames }) =>
      verbs.includes(verb) &&
      (!resourceNames ||
        resourceNames.includes(signer) ||
        resourceNames.includes(`${domain}/*`)),
  );
}

test.each(
  signers.flatMap((domain) => [
    ["sign", domain],
    ["attest", domain],
  ]),
)(
  "lets the certificate signer %s for %s/identity and refuses each other signer of that domain",
  async (verb, domain) => {
    expect(await may(verb!, `${domain}/identity`)).toBe(true);
    expect(await may(verb!, `${domain}/other`)).toBe(false);
  },
);

test("lets the certificate signer use no other signer", async () => {
  expect((await signerRules()).flatMap((rule) => rule.resourceNames)).toEqual(
    signers.map((domain) => `${domain}/identity`),
  );
});

test.each(signers)(
  "lets the certificate signer keep its own trust bundle of %s current",
  async (domain) => {
    const own = `${domain}:identity:primary-bundle`;
    for (const verb of ["create", "get", "list", "watch", "update"]) {
      expect(await mayOnBundle(verb, own), verb).toBe(true);
    }
    expect(await mayOnBundle("delete", own)).toBe(false);
  },
);

test.each(["update", "delete"])(
  "refuses the certificate signer the %s of a trust bundle of another name",
  async (verb) => {
    expect(
      await mayOnBundle(verb, "egress-mitm.ate.dev:mitm:primary-bundle"),
    ).toBe(false);
  },
);

const tcp = (port: number) => ({ protocol: "TCP", port });

async function policies(values: string[] = []) {
  return (await rendered(values))
    .filter(({ kind }) => kind === "NetworkPolicy")
    .map(({ metadata, spec }) => ({ namespace: metadata.namespace, spec }));
}

test("admits no connection to the certificate signer, and lets its namespace call only the API port and the cluster DNS", async () => {
  expect(await policies()).toEqual([
    {
      namespace: "podcertificate-controller-system",
      spec: {
        podSelector: {},
        policyTypes: ["Ingress", "Egress"],
        egress: [
          { to: [{ ipBlock: { cidr: "0.0.0.0/0" } }], ports: [tcp(6443)] },
          {
            to: [
              {
                namespaceSelector: {
                  matchLabels: {
                    "kubernetes.io/metadata.name": "kube-system",
                  },
                },
                podSelector: { matchLabels: { "k8s-app": "kube-dns" } },
              },
            ],
            ports: [{ protocol: "UDP", port: 53 }, tcp(53)],
          },
        ],
      },
    },
  ]);
});

test("narrows the API calls of the certificate signer to the API server that an environment names", async () => {
  const [policy] = await policies([
    "apiServer.cidrs={203.0.113.5/32}",
    "apiServer.port=443",
  ]);
  expect((policy!.spec as { egress: unknown[] }).egress[0]).toEqual({
    to: [{ ipBlock: { cidr: "203.0.113.5/32" } }],
    ports: [tcp(443)],
  });
});

test("refuses to render with no address for the API server, and says what to set", async () => {
  await expect(policies(["apiServer.cidrs=null"])).rejects.toThrow(
    "apiServer.cidrs is empty",
  );
});
