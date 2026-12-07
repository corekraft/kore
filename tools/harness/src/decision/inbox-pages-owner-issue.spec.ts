import { describe, expect, it, vi } from "vitest";
import { OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import { incompleteOf, withPageStates } from "./inbox-pages.js";
import type { InboxItem } from "./inbox-render.js";
import type { PageState } from "./page-gate.js";

vi.mock("./page-gate.js", () => ({ pageLinkOf: vi.fn() }));
vi.mock("./inbox-route.js", () => ({ inboxItemOf: vi.fn() }));
vi.mock("./inbox-route-gates.js", () => ({ heldByOwner: vi.fn() }));

const brief = (issue: number, held = false): InboxItem => ({
  route: "incomplete",
  issue,
  title: `brief ${issue}`,
  opened: "2026-12-01",
  missing: [{ field: "question", reason: "heading absent" }],
  ...(held ? { held: true as const } : {}),
});

const oneWay: InboxItem = {
  route: "one-way",
  issue: OWNER_ITEMS_ISSUE,
  title: "owner items",
  opened: "2026-12-01",
  unblocks: 0,
  counter: { kind: "none" },
};

describe("the owner-items issue is not an item of the owner page gate", () => {
  it.each([
    ["an incomplete brief with a hold label", brief(OWNER_ITEMS_ISSUE, true)],
    ["a one-way item", oneWay],
  ])(
    "reads no page for it as %s, and keeps its row with the flag on",
    async (_name, item) => {
      const check = vi.fn(async (): Promise<PageState> => ({
        state: "missing",
      }));

      const read = await withPageStates([item], check, true);

      expect(check).not.toHaveBeenCalled();
      expect(read.items).toEqual([item]);
      expect(read.checks).toEqual([]);
      expect(read.withheld).toEqual([]);
      expect(read.unreadable).toEqual([]);
    },
  );

  it("is not counted among the incomplete briefs the gate leaves out", () => {
    expect(incompleteOf([brief(OWNER_ITEMS_ISSUE), brief(3004)])).toEqual([
      3004,
    ]);
  });
});
