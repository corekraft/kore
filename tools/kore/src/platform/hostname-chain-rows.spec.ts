import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  hostnameChainStatus,
  type ChainLinkReaders,
  type ChainRepository,
} from "./hostname-chain.js";

vi.mock("../config/index.js");

const repository: ChainRepository = {
  environment: { kubeContext: "kore-prod" },
};

const accepted = {
  items: [
    {
      metadata: { name: "shop-external", namespace: "acme" },
      spec: { listeners: [{ name: "https", hostname: "shop.example.com" }] },
      status: {
        listeners: [
          {
            name: "https",
            conditions: [
              { type: "Accepted", status: "True" },
              { type: "Conflicted", status: "False" },
            ],
          },
        ],
      },
    },
  ],
};

const services = {
  items: [
    {
      metadata: { name: "shop", namespace: "acme" },
      spec: { organization: "acme", hostnames: ["shop.example.com"] },
    },
  ],
};

const readyReaders: ChainLinkReaders = {
  certificate: async () => ({ state: "ready", detail: "Certificate Ready" }),
  dns: async () => ({ state: "ready", detail: "DNS answers" }),
};

function scriptedRunner(listenerSets: unknown) {
  return {
    run: vi.fn(async (_command: string, args: string[]) => ({
      stdout: JSON.stringify(
        args.includes("services.platform.kore.dev") ? services : listenerSets,
      ),
      stderr: "",
      code: 0,
    })),
  };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("a claim whose every link is ready is a ready row that names the chain", async () => {
  const runner = scriptedRunner(accepted);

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
  const runner = scriptedRunner({ items: [] });
  const brokenDns: ChainLinkReaders = {
    certificate: readyReaders.certificate,
    dns: async () => ({ state: "broken", detail: "no DNS record" }),
  };

  const [row] = await hostnameChainStatus(repository, runner, brokenDns);

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toContain("no ListenerSet serves shop.example.com");
  expect(row?.detail).not.toContain("no DNS record");
});

test("a link that is not read yet degrades the row and says it is a stub", async () => {
  const runner = scriptedRunner(accepted);

  const [row] = await hostnameChainStatus(repository, runner);

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toBe(
    "Certificate is a stub until Names and certificates delivers its read of the chain",
  );
});

test("a row keeps every link, so the JSON chain matches the text", async () => {
  const runner = scriptedRunner(accepted);

  const [row] = await hostnameChainStatus(repository, runner, readyReaders);

  expect(row?.chain).toEqual([
    expect.objectContaining({ link: "claim", state: "ready" }),
    expect.objectContaining({ link: "listener-set", state: "ready" }),
    { link: "certificate", state: "ready", detail: "Certificate Ready" },
    { link: "dns", state: "ready", detail: "DNS answers" },
  ]);
});
