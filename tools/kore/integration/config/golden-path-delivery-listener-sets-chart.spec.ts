import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { withoutSourceHeaders } from "./golden-source-headers-support.js";

const run = promisify(execFile);
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
    signer: "s",
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
    signer: "s",
  },
});
const listenerArgs = [
  "--set",
  "suborgTenancy=true",
  "--set",
  "serviceRecords=true",
  "--set",
  "serviceListenerSets=true",
  "--set-string",
  "ingress.internalDomain=internal.kore.internal",
  "--set-string",
  "ingress.internalGateway.name=kore-gateway",
  "--set-string",
  "ingress.internalGateway.namespace=kore-system",
];
const externalArgs = [
  "--set-string",
  "ingress.externalGateway.name=kore-external",
  "--set-string",
  "ingress.externalGateway.namespace=kore-external-system",
];
const entry = {
  name: "auth-db",
  version: 17,
  size: "1Gi",
  retentionPolicy: "Retain",
};

let scratch: string;

beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "kore-listeners-"));
  await mkdir(join(scratch, "templates"));
  await writeFile(
    join(scratch, "Chart.yaml"),
    "apiVersion: v2\nname: expression\nversion: 0.1.0\n",
  );
  await writeFile(
    join(scratch, "templates/result.yaml"),
    "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: result\ndata:\n  result: {{ tpl .Values.expression .Values.record | quote }}\n",
  );
});

afterAll(async () => {
  await rm(scratch, { recursive: true, force: true });
});

async function delivery(...extra: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set-string",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set-string",
    `revision=${"c".repeat(40)}`,
    "--set-string",
    "environment=local",
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set-string",
    "ingress.platformDomain=kore.internal",
    "--set-string",
    "ingress.gatewayClassName=agentgateway",
    ...extra,
  ]);
  return stdout;
}

const valuesLine = /^ {10}values: '(.*)'$/m;

async function evaluate(
  values: string,
  metadata: object,
  spec: object,
): Promise<unknown> {
  const input = join(scratch, "input.json");
  await writeFile(
    input,
    JSON.stringify({ expression: values, record: { metadata, spec } }),
  );
  const { stdout } = await run("helm", [
    "template",
    "expression",
    scratch,
    "-f",
    input,
  ]);
  const quoted = /^ {2}result: (".*")$/m.exec(stdout)![1]!;
  return JSON.parse(JSON.parse(quoted) as string) as unknown;
}

const acme = { name: "shop" };

test("with service-listener-sets off the ApplicationSet passes no listener feature and no listener values", async () => {
  const off = await delivery();
  expect(off).not.toContain("features.service-listener-sets");
  expect(off).not.toContain("ingress.names");
  expect(off).not.toContain("internalListenerSet");
});

test("with service-listener-sets on and no suborg tenancy the render refuses and names the cause", async () => {
  await expect(delivery("--set", "serviceListenerSets=true")).rejects.toThrow(
    /serviceListenerSets needs suborgTenancy/,
  );
});

test("with service-listener-sets on and no internal domain or gateway the render refuses and names the cause", async () => {
  await expect(
    delivery(
      "--set",
      "suborgTenancy=true",
      "--set",
      "serviceRecords=true",
      "--set",
      "serviceListenerSets=true",
    ),
  ).rejects.toThrow(/serviceListenerSets needs ingress\.internalDomain/);
});

test("with service-listener-sets on the ApplicationSet passes the feature as a parameter", async () => {
  const on = await delivery(...listenerArgs);
  expect(on).toContain(
    `            - name: features.service-listener-sets\n              value: "true"\n`,
  );
});

test("with service-listener-sets on the values string names the service's routes from its record, by the serviceNames rule", async () => {
  const values = valuesLine.exec(await delivery(...listenerArgs))![1]!;
  await expect(
    evaluate(values, acme, { organization: "canary", gateway: "internal" }),
  ).resolves.toMatchObject({
    ingress: {
      names: { internal: "shop.canary.internal.kore.internal", public: [] },
      gateway: "internal",
      internalListenerSet: { namespace: "canary" },
    },
  });
});

const equalDomainsArgs = [
  ...listenerArgs,
  "--set-string",
  "ingress.internalDomain=kore.internal",
];

test("with equal internal and platform domains a platform service's values parent its route on the https-platform listener", async () => {
  const values = valuesLine.exec(await delivery(...equalDomainsArgs))![1]!;
  await expect(
    evaluate(values, acme, { organization: "platform", gateway: "internal" }),
  ).resolves.toMatchObject({
    ingress: {
      names: { internal: "shop.platform.kore.internal" },
      internalGateway: {
        name: "kore-gateway",
        namespace: "kore-system",
        sectionName: "https-platform",
      },
      internalListenerSet: { namespace: "platform" },
    },
  });
});

test("with equal internal and platform domains a service of another organization keeps the https listener and its internal ListenerSet", async () => {
  const values = valuesLine.exec(await delivery(...equalDomainsArgs))![1]!;
  const result = (await evaluate(values, acme, {
    organization: "canary",
    gateway: "internal",
  })) as { ingress: { internalGateway: Record<string, unknown> } };
  expect(result.ingress.internalGateway).not.toHaveProperty("sectionName");
});

test("with unequal internal and platform domains a platform service keeps the https listener and its internal ListenerSet", async () => {
  const values = valuesLine.exec(await delivery(...listenerArgs))![1]!;
  const result = (await evaluate(values, acme, {
    organization: "platform",
    gateway: "internal",
  })) as { ingress: { internalGateway: Record<string, unknown> } };
  expect(result.ingress.internalGateway).not.toHaveProperty("sectionName");
});

test("an external record with no hostnames gets its default public name, on the environment domain", async () => {
  const values = valuesLine.exec(
    await delivery(...listenerArgs, ...externalArgs),
  )![1]!;
  await expect(
    evaluate(values, acme, { organization: "canary", gateway: "external" }),
  ).resolves.toMatchObject({
    ingress: {
      names: {
        internal: "shop.canary.internal.kore.internal",
        public: ["shop.canary.kore.internal"],
      },
      gateway: "external",
      externalGateway: {
        name: "kore-external",
        namespace: "kore-external-system",
      },
    },
  });
});

test("an external record with hostnames gives its hostnames as the public names, not the default", async () => {
  const values = valuesLine.exec(
    await delivery(...listenerArgs, ...externalArgs),
  )![1]!;
  await expect(
    evaluate(values, acme, {
      organization: "canary",
      gateway: "external",
      hostnames: ["login", "shop.example.net"],
    }),
  ).resolves.toMatchObject({
    ingress: {
      names: {
        internal: "shop.canary.internal.kore.internal",
        public: ["login", "shop.example.net"],
      },
    },
  });
});

test("a record with no gateway field is internal, so it has no public names", async () => {
  const values = valuesLine.exec(await delivery(...listenerArgs))![1]!;
  await expect(
    evaluate(values, acme, { organization: "canary" }),
  ).resolves.toMatchObject({
    ingress: { gateway: "internal", names: { public: [] } },
  });
});

test("with service-listener-sets on and serviceDatabases on the values string keeps the databases and adds the ingress", async () => {
  const values = valuesLine.exec(
    await delivery(...listenerArgs, "--set", "serviceDatabases=true"),
  )![1]!;
  await expect(
    evaluate(values, acme, {
      organization: "canary",
      databases: [entry],
    }),
  ).resolves.toMatchObject({
    databases: [entry],
    ingress: { names: { internal: "shop.canary.internal.kore.internal" } },
  });
});

test("with service-listener-sets on and no databases the values string holds no databases", async () => {
  const values = valuesLine.exec(await delivery(...listenerArgs))![1]!;
  const result = (await evaluate(values, acme, {
    organization: "canary",
    databases: [entry],
  })) as Record<string, unknown>;
  expect(result).not.toHaveProperty("databases");
});

test("with service-listener-sets off, the render is the golden render", async () => {
  const root = await findRoot();
  const golden = await readFile(
    join(
      root,
      "tools/kore/integration/config/fixtures/golden-path-delivery-default.golden.yaml",
    ),
    "utf8",
  );
  expect(withoutSourceHeaders(await delivery()).trimEnd()).toBe(
    withoutSourceHeaders(golden).trimEnd(),
  );
});

const issuerArgs = [
  "--set-string",
  "ingress.externalGateway.issuer=letsencrypt-staging",
];

test("an external service gets the zone of its suborg and the external issuer", async () => {
  const values = valuesLine.exec(
    await delivery(...listenerArgs, ...externalArgs, ...issuerArgs),
  )![1]!;
  await expect(
    evaluate(values, acme, { organization: "canary", gateway: "external" }),
  ).resolves.toMatchObject({
    externalCertificates: {
      ownZone: "canary.kore.internal",
      ownZoneIssuer: "letsencrypt-staging",
    },
  });
});

test("an internal service gets no certificate values", async () => {
  const values = valuesLine.exec(
    await delivery(...listenerArgs, ...externalArgs, ...issuerArgs),
  )![1]!;
  await expect(
    evaluate(values, acme, { organization: "canary", gateway: "internal" }),
  ).resolves.not.toHaveProperty("externalCertificates");
});

test("with no external issuer an external service gets no certificate values", async () => {
  const values = valuesLine.exec(
    await delivery(...listenerArgs, ...externalArgs),
  )![1]!;
  await expect(
    evaluate(values, acme, { organization: "canary", gateway: "external" }),
  ).resolves.not.toHaveProperty("externalCertificates");
});

const claimingArgs = [
  ...listenerArgs,
  ...externalArgs,
  ...issuerArgs,
  "--set-json",
  `claimedNames=${JSON.stringify({ shop: ["shop.example.com"] })}`,
];

test("an external service that claims a foreign name gets the external issuer and the claimed names", async () => {
  const values = valuesLine.exec(await delivery(...claimingArgs))![1]!;
  await expect(
    evaluate(values, acme, { organization: "canary", gateway: "external" }),
  ).resolves.toMatchObject({
    externalCertificates: {
      issuer: "letsencrypt-staging",
      names: ["shop.example.com"],
    },
  });
});

test("an internal service that claims a foreign name gets no certificate values", async () => {
  const values = valuesLine.exec(await delivery(...claimingArgs))![1]!;
  await expect(
    evaluate(values, acme, { organization: "canary", gateway: "internal" }),
  ).resolves.not.toHaveProperty("externalCertificates");
});

const blog = { name: "blog" };

test("an external service that claims no foreign name gets its zone and no issuer or claimed names", async () => {
  const values = valuesLine.exec(await delivery(...claimingArgs))![1]!;
  const result = (await evaluate(values, blog, {
    organization: "canary",
    gateway: "external",
  })) as { externalCertificates: Record<string, unknown> };
  expect(result.externalCertificates).toEqual({
    ownZone: "canary.kore.internal",
    ownZoneIssuer: "letsencrypt-staging",
  });
});
