import { describe, expect, it, vi } from "vitest";
import {
  readDayWindows,
  type ListWindow,
} from "./decision-two-way-digest-windows.js";

const LIMIT = 4;
const refuse = (day: string, count: number) => `printed ${count} on ${day}`;

type Item = { day: string; id: number };

function listingOf(items: Item[]): ListWindow<Item> {
  return async (from, to) => {
    const matching = items.filter((item) => item.day >= from && item.day <= to);
    return {
      entries: matching.slice(0, LIMIT),
      full: matching.length >= LIMIT,
    };
  };
}

const spread = (count: number): Item[] =>
  Array.from({ length: count }, (_, index) => ({
    day: `2026-11-${String(22 + (index % 9)).padStart(2, "0")}`,
    id: index + 1,
  }));

describe("readDayWindows", () => {
  it("reads a range once and hands back its entries when the listing is under the limit", async () => {
    const items = spread(3);
    const read = vi.fn(listingOf(items));

    const entries = await readDayWindows(
      "2026-11-22",
      "2026-11-30",
      read,
      refuse,
    );

    expect(read).toHaveBeenCalledTimes(1);
    expect(entries).toEqual(items);
  });

  it("returns each entry once when a full range is halved into windows under the limit", async () => {
    const items = spread(10);

    const entries = await readDayWindows(
      "2026-11-22",
      "2026-11-30",
      listingOf(items),
      refuse,
    );

    expect(entries).toBeDefined();
    expect(
      (entries as Item[]).map((item) => item.id).sort((a, b) => a - b),
    ).toEqual(items.map((item) => item.id));
  });

  it("refuses a single day that alone is full, naming that day and the count", async () => {
    const items = Array.from({ length: 5 }, (_, index) => ({
      day: "2026-11-22",
      id: index + 1,
    }));

    const refused = await readDayWindows(
      "2026-11-22",
      "2026-11-30",
      listingOf(items),
      refuse,
    );

    expect(refused).toBe("printed 4 on 2026-11-22");
  });

  it("hands back a failed read's message and reads no later window", async () => {
    const read = vi.fn(async () => "gh pr list failed: rate limited");

    const refused = await readDayWindows(
      "2026-11-22",
      "2026-11-30",
      read,
      refuse,
    );

    expect(refused).toBe("gh pr list failed: rate limited");
    expect(read).toHaveBeenCalledTimes(1);
  });
});
