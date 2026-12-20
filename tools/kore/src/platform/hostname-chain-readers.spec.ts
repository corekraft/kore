import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  claimListenerLinks,
  type ChainRepository,
  type ClaimListenerLink,
} from "./hostname-chain-links.js";
import {
  chainLinkReadersFor,
  hostnameChainStatus,
  liveChainLinkReaders,
  type ChainTarget,
  type HostnameChainRow,
} from "./hostname-chain.js";

vi.mock("../config/index.js");
vi.mock("./hostname-chain-links.js");

const repository: ChainRepository = {
  environment: { kubeContext: "kore-prod" },
};

const target: ChainTarget = {
  kubeContext: "kore-prod",
  dnsServer: () => ({ address: "127.0.0.1", port: 5353 }),
};

const acceptedClaim: ClaimListenerLink = {
  host: "shop.example.com",
  service: "shop",
  namespace: "acme",
  listenerLink: {
    link: "listener-set",
    state: "ready",
    detail: "ListenerSet shop-external accepts shop.example.com",
  },
};

const certificateName = "shop-external-951623a2";

const readyCertificate = "True\tkore-local-ca\t";
const notReadyCertificate = "False\tkore-local-ca\tCertificate is not ready";
const acmeError =
  "Waiting for DNS-01 challenge propagation: DNS record not found";

const mutatingVerbs = [
  "apply",
  "create",
  "delete",
  "patch",
  "replace",
  "edit",
  "annotate",
  "label",
  "scale",
  "run",
  "exec",
  "cp",
  "drain",
  "cordon",
];

function scriptedKubectl(replies: {
  certificate: string;
  challenges?: string;
}) {
  return {
    run: vi.fn(async (_command: string, args: readonly string[]) => ({
      stdout: args.includes("challenges.acme.cert-manager.io")
        ? (replies.challenges ?? "")
        : replies.certificate,
      stderr: "",
      code: 0,
    })),
  };
}

function answeringHost() {
  return {
    probe: vi.fn(async () => ["203.0.113.10"]),
  };
}

async function statusRow(
  runner: ReturnType<typeof scriptedKubectl>,
  host: ReturnType<typeof answeringHost>,
): Promise<HostnameChainRow | undefined> {
  const rows = await hostnameChainStatus(
    repository,
    runner,
    liveChainLinkReaders(target, runner, host),
  );
  return rows[0];
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(claimListenerLinks).mockResolvedValue([acceptedClaim]);
});

test("a Certificate that is not Ready leaves its ACME error text on the first broken link", async () => {
  const runner = scriptedKubectl({
    certificate: notReadyCertificate,
    challenges: `shop.example.com\t${acmeError}\n`,
  });

  const row = await statusRow(runner, answeringHost());

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toContain(acmeError);
  expect(row?.chain.find((link) => link.link === "certificate")).toMatchObject({
    state: "broken",
  });
});

test("a missing DNS record reports its own text on the first broken link", async () => {
  const runner = scriptedKubectl({ certificate: readyCertificate });
  const host = {
    probe: vi.fn(async () => {
      throw Object.assign(new Error("queryA ENOTFOUND shop.example.com"), {
        code: "ENOTFOUND",
      });
    }),
  };

  const row = await statusRow(runner, host);

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toBe(
    "no DNS record answers shop.example.com on the platform DNS at 127.0.0.1:5353",
  );
});

test("a healthy chain reports chain ready", async () => {
  const runner = scriptedKubectl({ certificate: readyCertificate });

  const row = await statusRow(runner, answeringHost());

  expect(row).toMatchObject({
    status: "ready",
    detail: "chain ready: claim, ListenerSet, Certificate and DNS",
  });
});

test("reads the Certificate that certificate.yaml renders, with get verbs only", async () => {
  const runner = scriptedKubectl({
    certificate: notReadyCertificate,
    challenges: `shop.example.com\t${acmeError}\n`,
  });

  await statusRow(runner, answeringHost());

  const calls = runner.run.mock.calls;
  expect(calls.map(([command]) => command)).toEqual(calls.map(() => "kubectl"));
  const argLists = calls.map(([, args]) => args);
  expect(argLists).toContainEqual(
    expect.arrayContaining(["--namespace", "acme", "get", certificateName]),
  );
  for (const args of argLists) {
    expect(args).toContain("get");
    expect(args.filter((arg) => mutatingVerbs.includes(arg))).toEqual([]);
  }
});

test("a Certificate that kubectl cannot read reports kubectl's error text", async () => {
  const runner = {
    run: vi.fn(async () => {
      throw new Error(
        `Error from server (NotFound): certificates.cert-manager.io "${certificateName}" not found`,
      );
    }),
  };

  const row = await statusRow(runner, answeringHost());

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toContain(`"${certificateName}" not found`);
});

test("with service-listener-sets on, the chain reads its Certificate live", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const runner = scriptedKubectl({ certificate: readyCertificate });

  const readers = chainLinkReadersFor(
    repository,
    target,
    runner,
    answeringHost(),
  );
  const fact = await readers.certificate(acceptedClaim);

  expect(fact).toEqual({
    state: "ready",
    detail: `Certificate ${certificateName} is Ready`,
  });
  expect(runner.run).toHaveBeenCalled();
});

test("with service-listener-sets off, the chain keeps the stub and reads nothing", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const runner = scriptedKubectl({ certificate: readyCertificate });

  const readers = chainLinkReadersFor(
    repository,
    target,
    runner,
    answeringHost(),
  );
  const fact = await readers.certificate(acceptedClaim);

  expect(fact.state).toBe("not-read");
  expect(fact.detail).toContain("is a stub");
  expect(runner.run).not.toHaveBeenCalled();
});
