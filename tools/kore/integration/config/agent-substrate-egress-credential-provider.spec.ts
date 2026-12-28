import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parse } from "yaml";
import {
  chart,
  containers,
  id,
  rendered,
  renderText,
} from "./agent-substrate-egress-support.js";

const credentialProviderOn = [
  "--set",
  "features.egress-credential-provider=true",
];
const credentialProviderOff = [
  "--set",
  "features.egress-credential-provider=false",
];
const providerHost = "credential-provider.kore-credential-provider.svc";

async function providerArguments(): Promise<string[]> {
  const patch = parse(
    await readFile(join(await chart(), "patches/egress-gateway.yaml"), "utf8"),
  ) as { credentialProvider: string[] };
  return patch.credentialProvider;
}

async function providerPort(): Promise<number> {
  const address = (await providerArguments()).find((arg) =>
    arg.startsWith("--credential-provider-address="),
  )!;
  return Number(address.slice(address.lastIndexOf(":") + 1));
}

async function expectedArguments(): Promise<string[]> {
  return [
    "--credential-provider-name=kore",
    `--credential-provider-address=${providerHost}:${await providerPort()}`,
    `--credential-provider-server-name=${providerHost}`,
    "--credential-provider-ca-file=/run/servicedns.podcert.ate.dev/trust-bundle.pem",
    "--credential-provider-client-cert=/run/podidentity.podcert.ate.dev/credential-bundle.pem",
  ];
}

async function extProcArgs(values: string[] = []): Promise<string[]> {
  return (await containers(values)).find(({ name }) => name === "ext-proc")!
    .args!;
}

async function outboundPolicy(values: string[] = []) {
  return (await rendered(values)).find(
    (manifest) => id(manifest) === "NetworkPolicy/atenet-egress-outbound",
  )!;
}

test("names the credential provider in the arguments of ext-proc when its flag is on, as five arguments after the log level", async () => {
  expect(await extProcArgs(credentialProviderOn)).toEqual([
    ...(await extProcArgs()),
    ...(await expectedArguments()),
  ]);
});

test("renders the gateway byte-equal to its render without the flag when the flag is off", async () => {
  expect(await renderText(credentialProviderOff)).toBe(await renderText());
  expect(await extProcArgs(credentialProviderOff)).toEqual(
    await extProcArgs(),
  );
});

test("admits the gateway to the credential provider on its port in its outbound policy when its flag is on", async () => {
  expect(
    (await outboundPolicy(credentialProviderOn)).spec!.egress,
  ).toContainEqual({
    to: [
      {
        namespaceSelector: {
          matchLabels: { "kubernetes.io/metadata.name": "kore-credential-provider" },
        },
        podSelector: { matchLabels: { app: "credential-provider" } },
      },
    ],
    ports: [{ protocol: "TCP", port: await providerPort() }],
  });
});

test("adds no rule for the credential provider to the outbound policy when its flag is off", async () => {
  expect((await outboundPolicy(credentialProviderOff)).spec!.egress).toEqual(
    (await outboundPolicy()).spec!.egress,
  );
});

test("removes no line of the render when its flag is on", async () => {
  const off = (await renderText()).split("\n");
  const on = (await renderText(credentialProviderOn)).split("\n");
  expect(off.filter((line) => !on.includes(line))).toEqual([]);
});
