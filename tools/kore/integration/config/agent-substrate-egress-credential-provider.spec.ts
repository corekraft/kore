import { expect, test } from "vitest";
import { containers, renderText } from "./agent-substrate-egress-support.js";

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

test("changes no line of the gateway when its flag is on, other than the five credential arguments", async () => {
  const withoutArguments = (await renderText(credentialProviderOn))
    .split("\n")
    .filter((line) => !/--credential-provider-/.test(line));
  expect(withoutArguments).toEqual((await renderText()).split("\n"));
});
