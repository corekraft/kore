// The time to first live capability (plan 18, step 1b): the whole UTC days from 2026-11-28 to the first capability of ship-an-app to reach live, or the days so far while none has. Pure, so nothing is mocked here: its imports are its own constants and types.
import { describe, expect, it } from "vitest";
import {
  FIRST_LIVE_FROM,
  FIRST_LIVE_PRODUCT,
  firstLiveOf,
  type LiveCapability,
} from "./ladder-first-live.js";

const SHIP = FIRST_LIVE_PRODUCT;

/** A capability that serves the product and went live at `liveAt`, or has not gone live when none is given. */
const live = (
  id: string,
  liveAt: string | undefined,
  products: string[] = [SHIP],
): LiveCapability => ({
  id,
  products,
  liveAt: liveAt === undefined ? undefined : new Date(liveAt),
});

describe("firstLiveOf: the count and its start (plan 18, step 1b)", () => {
  it("counts from 2026-11-28, the day the plan names as its start", () => {
    expect(FIRST_LIVE_FROM).toBe("2026-11-28");
    expect(FIRST_LIVE_PRODUCT).toBe("ship-an-app");
  });

  it("prints the days so far, still open, while no capability of the product is live", () => {
    expect(firstLiveOf([], new Date("2026-11-29T12:00:00Z"))).toEqual({
      product: "ship-an-app",
      from: "2026-11-28",
      live: false,
      days: 1,
      capability: null,
      liveAt: null,
    });
  });

  it("counts zero days on 2026-11-28 itself, however late in the day", () => {
    expect(firstLiveOf([], new Date("2026-11-28T23:59:59.999Z")).days).toBe(0);
  });

  it("counts whole UTC calendar days, so a date ten days on reads as ten", () => {
    expect(firstLiveOf([], new Date("2026-12-08T00:00:00Z")).days).toBe(10);
  });
});

describe("firstLiveOf: which capability counts", () => {
  it("reports the first capability of the product to reach live, and its days to that date", () => {
    expect(
      firstLiveOf(
        [live("kb-check", "2026-12-05T10:00:00Z")],
        new Date("2026-12-10T00:00:00Z"),
      ),
    ).toEqual({
      product: "ship-an-app",
      from: "2026-11-28",
      live: true,
      days: 7,
      capability: "kb-check",
      liveAt: "2026-12-05",
    });
  });

  it("takes the earliest live capability of the product, whatever order they are listed in", () => {
    const first = firstLiveOf(
      [
        live("later", "2026-12-07T09:00:00Z"),
        live("earlier", "2026-12-03T09:00:00Z"),
      ],
      new Date("2026-12-10T00:00:00Z"),
    );
    expect(first.capability).toBe("earlier");
    expect(first.days).toBe(5);
  });

  it("breaks a tie at the same moment by the capability's id, so the answer is stable", () => {
    const first = firstLiveOf(
      [
        live("zeta", "2026-12-03T09:00:00Z"),
        live("alpha", "2026-12-03T09:00:00Z"),
      ],
      new Date("2026-12-10T00:00:00Z"),
    );
    expect(first.capability).toBe("alpha");
  });

  it("ignores a capability of another product, however early it went live", () => {
    const counted = firstLiveOf(
      [
        live("other", "2026-11-30T09:00:00Z", ["kore-local"]),
        live("ship", "2026-12-05T10:00:00Z"),
      ],
      new Date("2026-12-10T00:00:00Z"),
    );
    expect(counted.capability).toBe("ship");
    expect(counted.days).toBe(7);
  });

  it("keeps a capability that serves the product among others live", () => {
    const counted = firstLiveOf(
      [live("shared", "2026-12-04T10:00:00Z", ["kore-local", SHIP])],
      new Date("2026-12-10T00:00:00Z"),
    );
    expect(counted.capability).toBe("shared");
  });
});

describe("firstLiveOf: what is not live yet", () => {
  it("does not count a capability that has never gone live", () => {
    expect(
      firstLiveOf(
        [live("waiting", undefined)],
        new Date("2026-12-10T00:00:00Z"),
      ),
    ).toMatchObject({ live: false, capability: null, days: 12 });
  });

  it("does not count a capability whose live date falls after the as-of time", () => {
    expect(
      firstLiveOf(
        [live("future", "2026-12-12T00:00:00Z")],
        new Date("2026-12-10T00:00:00Z"),
      ),
    ).toMatchObject({ live: false, capability: null, days: 12 });
  });

  it("counts a capability that goes live exactly at the as-of time", () => {
    expect(
      firstLiveOf(
        [live("now", "2026-12-10T00:00:00Z")],
        new Date("2026-12-10T00:00:00Z"),
      ),
    ).toMatchObject({ live: true, capability: "now", days: 12 });
  });

  it("carries no target and no pass or fail: only the figures and the stated start", () => {
    const counted = firstLiveOf([], new Date("2026-11-29T12:00:00Z"));
    expect(Object.keys(counted).sort()).toEqual(
      ["capability", "days", "from", "live", "liveAt", "product"].sort(),
    );
  });
});
