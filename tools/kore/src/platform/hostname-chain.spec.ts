import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  hostnameChainStatus,
  type ChainLinkReaders,
} from "./hostname-chain.js";

vi.mock("../config/index.js");

const repository = {
  environment: { name: "vps", kubeContext: "kore-prod" },
} as unknown as Repository;

const readyLinks: ChainLinkReaders = {
  certificate: async () => ({ state: "ready", detail: "Certificate Ready" }),
  dns: async () => ({ state: "ready", detail: "DNS answers" }),
};

const serviceItems = {
  items: [
    {
      metadata: { name: "shop", namespace: "acme" },
      spec: { organization: "acme", hostnames: ["shop.example.com"] },
    },
  ],
};

const ownListenerSet = {
  items: [
    {
      metadata: { name: "shop-external", namespace: "acme" },
      spec: {
        listeners: [{ name: "https", hostname: "shop.example.com" }],
      },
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

const lostListenerSet = {
  items: [
    {
      metadata: { name: "shop-external", namespace: "acme" },
      spec: {
        listeners: [{ name: "https", hostname: "shop.example.com" }],
      },
      status: {
        listeners: [
          {
            name: "https",
            conditions: [
              { type: "Accepted", status: "False" },
              { type: "Conflicted", status: "True" },
            ],
          },
        ],
      },
    },
    {
      metadata: { name: "shop-external", namespace: "globex" },
      spec: {
        listeners: [{ name: "https", hostname: "shop.example.com" }],
      },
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

function scriptedRunner(listenerSets: unknown) {
  return {
    run: vi.fn(async (_command: string, args: string[]) => {
      const stdout = args.includes("services.platform.kore.dev")
        ? JSON.stringify(serviceItems)
        : JSON.stringify(listenerSets);
      return { stdout, stderr: "", exitCode: 0 };
    }),
  };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("reads nothing from the cluster while service-listener-sets is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const runner = scriptedRunner(ownListenerSet);

  const rows = await hostnameChainStatus(repository, runner as unknown as Runner);

  expect(rows).toEqual([]);
  expect(runner.run).not.toHaveBeenCalled();
});

test("reports a healthy chain as ready, with every link ready", async () => {
  const runner = scriptedRunner(ownListenerSet);

  const rows = await hostnameChainStatus(
    repository,
    runner as unknown as Runner,
    readyLinks,
  );

  expect(rows).toEqual([
    expect.objectContaining({
      name: "hostname-chain:shop.example.com",
      status: "ready",
      detail: "chain ready: claim, ListenerSet, Certificate and DNS",
    }),
  ]);
});

test("names the missing ListenerSet as the first broken link, with its remedy", async () => {
  const runner = scriptedRunner({ items: [] });

  const [row] = await hostnameChainStatus(
    repository,
    runner as unknown as Runner,
    readyLinks,
  );

  expect(row).toMatchObject({
    status: "degraded",
    detail:
      "no ListenerSet serves shop.example.com in namespace acme: deliver the service into its suborg namespace so the workload chart renders its ListenerSet",
  });
});

test("names the suborg that holds the name when this suborg lost the conflict", async () => {
  const runner = scriptedRunner(lostListenerSet);

  const [row] = await hostnameChainStatus(
    repository,
    runner as unknown as Runner,
    readyLinks,
  );

  expect(row).toMatchObject({
    status: "degraded",
    namespace: "acme",
    detail:
      "shop.example.com is held by suborg globex: its ListenerSet won the name, so suborg acme lost it; choose another name or remove the claim",
  });
});

test("reports only the first broken link, never a later one", async () => {
  const runner = scriptedRunner({ items: [] });
  const brokenDns: ChainLinkReaders = {
    certificate: async () => ({ state: "ready", detail: "Certificate Ready" }),
    dns: async () => ({ state: "broken", detail: "no DNS record" }),
  };

  const [row] = await hostnameChainStatus(
    repository,
    runner as unknown as Runner,
    brokenDns,
  );

  expect(row?.detail).toContain("no ListenerSet serves shop.example.com");
  expect(row?.detail).not.toContain("no DNS record");
});

test("keeps each link in the row so --json carries the same chain", async () => {
  const runner = scriptedRunner(ownListenerSet);

  const [row] = await hostnameChainStatus(
    repository,
    runner as unknown as Runner,
    readyLinks,
  );

  expect(row).toHaveProperty("chain", [
    expect.objectContaining({ link: "claim", state: "ready" }),
    expect.objectContaining({ link: "listener-set", state: "ready" }),
    expect.objectContaining({ link: "certificate", state: "ready" }),
    expect.objectContaining({ link: "dns", state: "ready" }),
  ]);
});

test("only reads the cluster, never mutates it", async () => {
  const runner = scriptedRunner(ownListenerSet);

  await hostnameChainStatus(repository, runner as unknown as Runner, readyLinks);

  for (const [, args] of runner.run.mock.calls) {
    expect(args).toContain("get");
    expect(args).not.toContain("apply");
    expect(args).not.toContain("patch");
    expect(args).not.toContain("delete");
  }
});
