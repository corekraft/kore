// The ranking ask's item and its post: the item lists each product's value and time-criticality, pre-fills the capabilities and never defaults on silence. The post is the sender domain's signed body, passed through unchanged; a refused signature posts nothing. The sender domain is mocked, so this spec tests only the ask's own steps (ADR 0098).

import { beforeEach, describe, expect, it, vi } from "vitest";
import { carriesApproval, signedBody } from "../sender/index.js";
import {
  RANKING_ITEM_MARKER,
  RankingAskError,
  askRanking,
  rankingItem,
  type RankingAskPorts,
} from "./ranking-ask.js";
import type { Ranking } from "./ranking.js";

vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));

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

const ENV = { KORE_ROLE: "writer", KORE_AGENT: "fix-x" };
const SIGNED = "sender: writer fix-x (plan ranking-ask)\nthe signed item";
const POSTED = "https://github.com/corekraft/kore/issues/1923#issuecomment-9";
const UPDATED = "https://github.com/corekraft/kore/issues/1923#issuecomment-42";

/** Ports whose calls the spec reads back: a typed mock for each, with the given existing items. */
function portsWith(existing: readonly number[] = []) {
  return {
    env: ENV,
    existing: vi.fn<RankingAskPorts["existing"]>(() =>
      Promise.resolve(existing),
    ),
    post: vi.fn<RankingAskPorts["post"]>(() => Promise.resolve(POSTED)),
    update: vi.fn<RankingAskPorts["update"]>(() => Promise.resolve(UPDATED)),
  } satisfies RankingAskPorts;
}

beforeEach(() => {
  vi.mocked(signedBody).mockReset();
  vi.mocked(signedBody).mockReturnValue({ body: SIGNED });
});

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
  it("signs the item with the spawn environment, then posts the signed body unchanged", async () => {
    const ports = portsWith();

    const asked = await askRanking(ports, RANKING);

    expect(asked).toEqual({ action: "posted", url: POSTED });
    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "plan ranking-ask",
      rankingItem(RANKING),
    );
    expect(ports.post).toHaveBeenCalledTimes(1);
    expect(ports.post).toHaveBeenCalledWith(SIGNED);
    expect(ports.update).not.toHaveBeenCalled();
  });

  it("updates the item it posted with the signed body, instead of posting a second one", async () => {
    const ports = portsWith([42]);

    const asked = await askRanking(ports, RANKING);

    expect(asked).toEqual({ action: "updated", url: UPDATED });
    expect(ports.update).toHaveBeenCalledWith(42, SIGNED);
    expect(ports.post).not.toHaveBeenCalled();
  });

  it("refuses two items and changes neither, naming each one", async () => {
    const ports = portsWith([42, 43]);

    const failure = askRanking(ports, RANKING);

    await expect(failure).rejects.toBeInstanceOf(RankingAskError);
    await expect(failure).rejects.toThrow(/#issuecomment-42, #issuecomment-43/);
    expect(ports.post).not.toHaveBeenCalled();
    expect(ports.update).not.toHaveBeenCalled();
  });

  it("refuses a ranking with no products without signing or posting", async () => {
    const ports = portsWith();

    await expect(
      askRanking(ports, { products: new Map(), capabilities: new Map() }),
    ).rejects.toThrow(/no products/);
    expect(signedBody).not.toHaveBeenCalled();
    expect(ports.post).not.toHaveBeenCalled();
    expect(ports.update).not.toHaveBeenCalled();
  });

  it("posts nothing when the sender domain refuses the item, and names its refusal", async () => {
    vi.mocked(signedBody).mockReturnValue({
      error: "REFUSED: no session name",
    });
    const ports = portsWith();

    const failure = askRanking(ports, RANKING);

    await expect(failure).rejects.toBeInstanceOf(RankingAskError);
    await expect(failure).rejects.toThrow("REFUSED: no session name");
    expect(ports.existing).not.toHaveBeenCalled();
    expect(ports.post).not.toHaveBeenCalled();
    expect(ports.update).not.toHaveBeenCalled();
  });
});
