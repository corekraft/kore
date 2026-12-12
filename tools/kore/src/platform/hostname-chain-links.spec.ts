import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { claimListenerLinks, type ChainRepository } from "./hostname-chain-links.js";

vi.mock("../config/index.js");

const repository: ChainRepository = {
  environment: { kubeContext: "kore-prod" },
};

const serviceItems = {
  items: [
    {
      metadata: { name: "shop", namespace: "acme" },
      spec: { organization: "acme", hostnames: ["shop.example.com"] },
    },
  ],
};

const listenerSet = (
  namespace: string,
  accepted: string,
  conflicted: string,
) => ({
  metadata: { name: "shop-external", namespace },
  spec: { listeners: [{ name: "https", hostname: "shop.example.com" }] },
  status: {
    listeners: [
      {
        name: "https",
        conditions: [
          { type: "Accepted", status: accepted },
          { type: "Conflicted", status: conflicted },
        ],
      },
    ],
  },
});

function scriptedRunner(listenerSets: unknown) {
  return {
    run: vi.fn(async (_command: string, args: string[]) => ({
      stdout: JSON.stringify(
        args.includes("services.platform.kore.dev")
          ? serviceItems
          : listenerSets,
      ),
      stderr: "",
      code: 0,
    })),
  };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("reads nothing from the cluster while service-listener-sets is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const runner = scriptedRunner({ items: [] });

  const links = await claimListenerLinks(
    repository,
    runner,
  );

  expect(links).toEqual([]);
  expect(runner.run).not.toHaveBeenCalled();
});

test("a ListenerSet in the claimant's namespace that accepts the name is a ready link", async () => {
  const runner = scriptedRunner({
    items: [listenerSet("acme", "True", "False")],
  });

  const [link] = await claimListenerLinks(
    repository,
    runner,
  );

  expect(link?.listenerLink).toEqual({
    link: "listener-set",
    state: "ready",
    detail: "ListenerSet shop-external accepts shop.example.com",
  });
});

test("names the missing ListenerSet with its remedy when the claimant's namespace has none", async () => {
  const runner = scriptedRunner({ items: [] });

  const [link] = await claimListenerLinks(
    repository,
    runner,
  );

  expect(link?.listenerLink).toEqual({
    link: "listener-set",
    state: "broken",
    detail:
      "no ListenerSet serves shop.example.com in namespace acme: deliver the service into its suborg namespace so the workload chart renders its ListenerSet",
  });
});

test("names the suborg that holds the name when this suborg's ListenerSet lost the conflict", async () => {
  const runner = scriptedRunner({
    items: [
      listenerSet("acme", "False", "True"),
      listenerSet("globex", "True", "False"),
    ],
  });

  const [link] = await claimListenerLinks(
    repository,
    runner,
  );

  expect(link?.listenerLink).toEqual({
    link: "listener-set",
    state: "broken",
    detail:
      "shop.example.com is held by suborg globex: its ListenerSet won the name, so suborg acme lost it; choose another name or remove the claim",
  });
});

test("reports a ListenerSet that is not accepted with the condition's message", async () => {
  const runner = scriptedRunner({
    items: [
      {
        ...listenerSet("acme", "False", "False"),
        status: {
          listeners: [
            {
              name: "https",
              conditions: [
                {
                  type: "Accepted",
                  status: "False",
                  message: "the Gateway refused the listener",
                },
              ],
            },
          ],
        },
      },
    ],
  });

  const [link] = await claimListenerLinks(
    repository,
    runner,
  );

  expect(link?.listenerLink.detail).toBe(
    "ListenerSet shop-external in namespace acme did not accept shop.example.com: the Gateway refused the listener",
  );
});

test("only reads the cluster, never mutates it", async () => {
  const runner = scriptedRunner({ items: [] });

  await claimListenerLinks(repository, runner);

  for (const [, args] of runner.run.mock.calls) {
    expect(args).toContain("get");
    expect(args).not.toContain("apply");
    expect(args).not.toContain("patch");
    expect(args).not.toContain("delete");
  }
});
