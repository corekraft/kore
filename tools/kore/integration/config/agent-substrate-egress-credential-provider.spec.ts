import { expect, test } from "vitest";
import {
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
const credentialProviderArguments = [
  "--credential-provider-name=kore",
  "--credential-provider-address=credential-provider.kore-credential-provider.svc:8443",
  "--credential-provider-server-name=credential-provider.kore-credential-provider.svc",
  "--credential-provider-ca-file=/run/servicedns.podcert.ate.dev/trust-bundle.pem",
  "--credential-provider-client-cert=/run/podidentity.podcert.ate.dev/credential-bundle.pem",
];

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
    ...credentialProviderArguments,
  ]);
});

test("renders the gateway byte-equal to its render without the flag when the flag is off", async () => {
  expect(await renderText(credentialProviderOff)).toBe(await renderText());
  expect(await extProcArgs(credentialProviderOff)).toEqual(
    await extProcArgs(),
  );
});

test("admits the gateway to the credential provider on TCP 8443 in its outbound policy when its flag is on", async () => {
  expect((await outboundPolicy(credentialProviderOn)).spec!.egress).toContainEqual(
    {
      to: [
        {
          namespaceSelector: {
            matchLabels: { "kubernetes.io/metadata.name": "kore-credential-provider" },
          },
          podSelector: { matchLabels: { app: "credential-provider" } },
        },
      ],
      ports: [{ protocol: "TCP", port: 8443 }],
    },
  );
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
