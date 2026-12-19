import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  claimListenerLinks,
  type ChainRepository,
  type ClaimListenerLink,
} from "./hostname-chain-links.js";
import {
  hostnameChainStatus,
  type ChainClaim,
  type ChainLinkReaders,
} from "./hostname-chain.js";

vi.mock("../config/index.js");
vi.mock("./hostname-chain-links.js");

const repository: ChainRepository = {
  environment: { kubeContext: "kore-prod" },
};

const runner = { run: vi.fn() };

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

const missingClaim: ClaimListenerLink = {
  ...acceptedClaim,
  listenerLink: {
    link: "listener-set",
    state: "broken",
    detail:
      "no ListenerSet serves shop.example.com in namespace acme: deliver the service into its suborg namespace so the workload chart renders its ListenerSet",
  },
};

const readyReaders: ChainLinkReaders = {
  certificate: async () => ({ state: "ready", detail: "Certificate Ready" }),
  dns: async () => ({ state: "ready", detail: "DNS answers" }),
};

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(claimListenerLinks).mockResolvedValue([acceptedClaim]);
});

test("returns no rows and reads no claim while service-listener-sets is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);

  const rows = await hostnameChainStatus(repository, runner, readyReaders);

  expect(rows).toEqual([]);
  expect(claimListenerLinks).not.toHaveBeenCalled();
});

test("a claim whose every link is ready is a ready row that names the chain", async () => {
  const [row] = await hostnameChainStatus(repository, runner, readyReaders);

  expect(row).toMatchObject({
    name: "hostname-chain:shop.example.com",
    namespace: "acme",
    status: "ready",
    detail: "chain ready: claim, ListenerSet, Certificate and DNS",
  });
  expect(row?.chain.map((link) => link.link)).toEqual([
    "claim",
    "listener-set",
    "certificate",
    "dns",
  ]);
});

test("a row names the first broken link and never a later one", async () => {
  vi.mocked(claimListenerLinks).mockResolvedValue([missingClaim]);
  const brokenDns: ChainLinkReaders = {
    certificate: async () => ({ state: "ready", detail: "Certificate Ready" }),
    dns: async () => ({ state: "broken", detail: "no DNS record" }),
  };

  const [row] = await hostnameChainStatus(repository, runner, brokenDns);

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toContain("no ListenerSet serves shop.example.com");
  expect(row?.detail).not.toContain("no DNS record");
});

test("a link that is not read yet degrades the row and says it is a stub", async () => {
  const [row] = await hostnameChainStatus(repository, runner);

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toBe(
    "Certificate is a stub until Names and certificates delivers its read of the chain",
  );
});

test("a row keeps every link, so the JSON chain matches the text", async () => {
  const [row] = await hostnameChainStatus(repository, runner, readyReaders);

  expect(row?.chain).toEqual([
    expect.objectContaining({ link: "claim", state: "ready" }),
    expect.objectContaining({ link: "listener-set", state: "ready" }),
    { link: "certificate", state: "ready", detail: "Certificate Ready" },
    { link: "dns", state: "ready", detail: "DNS answers" },
  ]);
});

test("each link reader is handed the whole claim, so the Certificate can be named", async () => {
  const certificate = vi.fn((claim: ChainClaim) =>
    readyReaders.certificate(claim),
  );
  const dns = vi.fn((claim: ChainClaim) => readyReaders.dns(claim));

  await hostnameChainStatus(repository, runner, { certificate, dns });

  expect(certificate).toHaveBeenCalledWith(
    expect.objectContaining({
      host: "shop.example.com",
      service: "shop",
      namespace: "acme",
    }),
  );
});
