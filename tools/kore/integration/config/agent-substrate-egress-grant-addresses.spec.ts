import { expect, test } from "vitest";
import { renderText } from "./agent-substrate-egress-support.js";

const host = "recording-api.kore-credential-provider.svc";
const serviceCidr = "10.96.0.0/12";

const grant = (address: string, overrides: Record<string, unknown> = {}) => ({
  host,
  port: 80,
  podPort: 8080,
  address,
  ...overrides,
});

function render(grants: unknown[], cidr: string | null = serviceCidr) {
  return renderText([
    "--set",
    "features.agent-runtime-grants=true",
    "--set-json",
    `egress.grants=${JSON.stringify(grants)}`,
    ...(cidr === null ? [] : ["--set", `egress.serviceCidr=${cidr}`]),
  ]);
}

test.each([
  ["the low edge", "10.96.0.0"],
  ["the high edge", "10.111.255.255"],
])(
  "renders a grant address at %s of the service CIDR into the gateway",
  async (_, address) => {
    expect(await render([grant(address)])).toContain(`"address":"${address}"`);
  },
);

test.each([
  ["just below the low edge", "10.95.255.255"],
  ["just above the high edge", "10.112.0.0"],
  ["a public address", "8.8.8.8"],
])(
  "refuses a grant address at %s, outside the service CIDR, and names it",
  async (_, address) => {
    await expect(render([grant(address)])).rejects.toThrow(
      `egress.grants holds address "${address}", which lies outside egress.serviceCidr ${serviceCidr}`,
    );
  },
);

test("refuses a grant with no address at render, and says which fields to write", async () => {
  await expect(render([grant("", { address: undefined })])).rejects.toThrow(
    "Write each grant with exactly host, port, podPort and address",
  );
});

test("refuses a grant when no service CIDR is set, and names egress.serviceCidr", async () => {
  await expect(render([grant("10.96.0.60")], null)).rejects.toThrow(
    "egress.serviceCidr is empty, and egress.grants names a grant. Set the service CIDR of the environment, such as 10.96.0.0/12, in its environment file, because each grant address must lie inside it.",
  );
});

test("refuses a malformed service CIDR, and names it", async () => {
  await expect(render([grant("10.96.0.60")], "10.96.0.0/33")).rejects.toThrow(
    'egress.serviceCidr is "10.96.0.0/33"',
  );
});

test("refuses port 443 of a grant, because the plain route carries no TLS, and names the port", async () => {
  await expect(render([grant("10.96.0.60", { port: 443 })])).rejects.toThrow(
    "egress.grants holds port 443, which the plain route does not carry",
  );
});

test("refuses two grants with one host at render, and names the host", async () => {
  await expect(
    render([
      grant("10.96.0.60"),
      grant("10.96.0.61", { port: 8080, podPort: 9090 }),
    ]),
  ).rejects.toThrow(`egress.grants holds the host "${host}" twice`);
});
