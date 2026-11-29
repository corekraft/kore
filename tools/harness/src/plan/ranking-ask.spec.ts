// The ranking ask's item and its post: the item lists each product's value and time-criticality, pre-fills the capabilities, never defaults on silence, and is signed with its sender line. A rerun updates the item it posted, and two items are refused with nothing written. The ports are mocked, so this spec tests only the ask's own steps (ADR 0098).

import { describe, expect, it, vi } from "vitest";
import { carriesApproval } from "../sender/index.js";
import {
  RANKING_ITEM_MARKER,
  RankingAskError,
  askRanking,
  rankingItem,
  type RankingAskPorts,
} from "./ranking-ask.js";
import type { Ranking } from "./ranking.js";

const PRODUCTS: Ranking["products"] = new Map([
  [
    "Ship an app from push to flag-on",
    { value: 13, timeCriticality: "urgent" },
  ],
  ["Rebuild the box", { value: 8, timeCriticality: "normal" }],
  ["Names serve on vps", { value: 5, timeCriticality: "normal" }],
  ["Host maintenance with no hand", { value: 3, timeCriticality: "normal" }],
  ["A suborg is a safe sandbox", { value: 2, timeCriticality: "normal" }],
]);

const RANKING: Ranking = { products: PRODUCTS, capabilities: new Map() };

const POSTED = "https://github.com/corekraft/kore/issues/1923#issuecomment-9";
const UPDATED = "https://github.com/corekraft/kore/issues/1923#issuecomment-42";
const SENDER = "sender: the main session (plan ranking-ask)\n";

function portsWith(
  overrides: Partial<RankingAskPorts> = {},
): RankingAskPorts & {
  existing: ReturnType<typeof vi.fn<() => Promise<readonly number[]>>>;
  post: ReturnType<typeof vi.fn<(body: string) => Promise<string>>>;
  update: ReturnType<
    typeof vi.fn<(id: number, body: string) => Promise<string>>
  >;
} {
  return {
    env: {},
    existing: vi.fn(() => Promise.resolve([])),
    post: vi.fn(() => Promise.resolve(POSTED)),
    update: vi.fn(() => Promise.resolve(UPDATED)),
    ...overrides,
  } as RankingAskPorts & {
    existing: ReturnType<typeof vi.fn<() => Promise<readonly number[]>>>;
    post: ReturnType<typeof vi.fn<(body: string) => Promise<string>>>;
    update: ReturnType<
      typeof vi.fn<(id: number, body: string) => Promise<string>>
    >;
  };
}

describe("rankingItem", () => {
  it("lists each product with its value and time-criticality, in the ranking's order", () => {
    const item = rankingItem(RANKING);

    expect(item).toContain(
      "- Ship an app from push to flag-on: value 13, urgent",
    );
    expect(item).toContain("- Rebuild the box: value 8, normal");
    expect(item).toContain("- A suborg is a safe sandbox: value 2, normal");
    const first = item.indexOf("Ship an app");
    const last = item.indexOf("A suborg is a safe sandbox");
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(item.indexOf("Rebuild the box"));
    expect(item.indexOf("Rebuild the box")).toBeLessThan(last);
  });

  it("states that it never defaults on silence and that bd priority applies until answered", () => {
    const item = rankingItem(RANKING);

    expect(item).toMatch(/never defaults on silence/);
    expect(item).toMatch(/bd priority applies/);
    expect(item).toMatch(/until you answer/);
  });

  it("pre-fills capabilities from their product and says that accepting the pre-fill accepts them", () => {
    const item = rankingItem(RANKING);

    expect(item).toMatch(
      /Capabilities take their cross-domain product's value and time-criticality, pre-filled/,
    );
    expect(item).toContain("`approve` accepts it all");
  });

  it("lists an explicit capability override beside the pre-fill", () => {
    const item = rankingItem({
      products: PRODUCTS,
      capabilities: new Map([
        ["Backup restore", { value: 13, timeCriticality: "urgent" }],
      ]),
    });

    expect(item).toContain("- Backup restore: value 13, urgent");
  });

  it("starts with the marker that finds the item again on a rerun", () => {
    expect(rankingItem(RANKING).startsWith(RANKING_ITEM_MARKER)).toBe(true);
  });

  it("carries no guardrail approval line, so the post is never refused for its own text", () => {
    expect(carriesApproval(rankingItem(RANKING))).toBe(false);
  });
});

describe("askRanking", () => {
  it("posts one comment signed with the main session's sender line when no item exists", async () => {
    const ports = portsWith();

    const asked = await askRanking(ports, RANKING);

    expect(asked).toEqual({ action: "posted", url: POSTED });
    expect(ports.post).toHaveBeenCalledTimes(1);
    const body = ports.post.mock.calls[0]?.[0] ?? "";
    expect(body.startsWith(SENDER)).toBe(true);
    expect(body).toContain(RANKING_ITEM_MARKER);
    expect(ports.update).not.toHaveBeenCalled();
  });

  it("signs the post with the session's own sender line when a pane asks", async () => {
    const ports = portsWith({
      env: { KORE_ROLE: "writer", KORE_AGENT: "fix-x" },
    });

    await askRanking(ports, RANKING);

    const body = ports.post.mock.calls[0]?.[0] ?? "";
    expect(body.startsWith("sender: writer fix-x (plan ranking-ask)\n")).toBe(
      true,
    );
  });

  it("updates the item it posted instead of posting a second one", async () => {
    const ports = portsWith({
      existing: vi.fn(() => Promise.resolve([42])),
    });

    const asked = await askRanking(ports, RANKING);

    expect(asked).toEqual({ action: "updated", url: UPDATED });
    expect(ports.update).toHaveBeenCalledTimes(1);
    expect(ports.update.mock.calls[0]?.[0]).toBe(42);
    expect(ports.update.mock.calls[0]?.[1]).toContain(RANKING_ITEM_MARKER);
    expect(ports.post).not.toHaveBeenCalled();
  });

  it("refuses two items and changes neither, naming each one", async () => {
    const ports = portsWith({
      existing: vi.fn(() => Promise.resolve([42, 43])),
    });

    const failure = askRanking(ports, RANKING);

    await expect(failure).rejects.toBeInstanceOf(RankingAskError);
    await expect(failure).rejects.toThrow(/#issuecomment-42, #issuecomment-43/);
    expect(ports.post).not.toHaveBeenCalled();
    expect(ports.update).not.toHaveBeenCalled();
  });

  it("refuses a ranking with no products and posts nothing", async () => {
    const ports = portsWith();

    await expect(
      askRanking(ports, { products: new Map(), capabilities: new Map() }),
    ).rejects.toThrow(/no products/);
    expect(ports.post).not.toHaveBeenCalled();
    expect(ports.update).not.toHaveBeenCalled();
  });

  it("refuses a pane whose sender line cannot name its session, and posts nothing", async () => {
    const ports = portsWith({ env: { KORE_ROLE: "writer" } });

    await expect(askRanking(ports, RANKING)).rejects.toBeInstanceOf(
      RankingAskError,
    );
    expect(ports.post).not.toHaveBeenCalled();
    expect(ports.update).not.toHaveBeenCalled();
  });
});
