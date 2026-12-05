import { describe, expect, it } from "vitest";
import { history, type Placed } from "./history.js";

async function* lines(values: readonly string[]): AsyncIterable<string> {
  yield* values;
}

async function* placed(
  values: readonly Placed<string>[],
): AsyncIterable<Placed<string>> {
  yield* values;
}

async function order(
  archived: readonly Placed<string>[],
  live: readonly string[],
): Promise<string[]> {
  const out: string[] = [];
  for await (const slot of history(placed(archived), lines(live))) {
    out.push(
      slot.from === "archive"
        ? `${slot.position} archive ${slot.item}`
        : `${slot.position} live ${slot.line}`,
    );
  }
  return out;
}

describe("history puts archived events back among the live lines by position", () => {
  it("interleaves archived events where the ledger first wrote them", async () => {
    expect(
      await order(
        [
          { position: 1, item: "A" },
          { position: 2, item: "B" },
        ],
        ["x", "y", "z"],
      ),
    ).toEqual([
      "0 live x",
      "1 archive A",
      "2 archive B",
      "3 live y",
      "4 live z",
    ]);
  });

  it("keeps archived events that were written last after every live line", async () => {
    expect(await order([{ position: 2, item: "B" }], ["x", "y"])).toEqual([
      "0 live x",
      "1 live y",
      "2 archive B",
    ]);
  });

  it("takes no position for an empty line", async () => {
    expect(await order([{ position: 1, item: "A" }], ["x", "", "y"])).toEqual([
      "0 live x",
      "1 archive A",
      "2 live y",
    ]);
  });

  it("refuses an archived event whose position leaves a gap no live line can fill", async () => {
    await expect(order([{ position: 5, item: "A" }], ["x"])).rejects.toThrow(
      "an archived event sits at position 5",
    );
  });

  it("tells the reader what to keep when an archive does not fit, and does not advise a rerun that cannot fix it", async () => {
    const failure = order([{ position: 5, item: "A" }], ["x"]);
    await expect(failure).rejects.toThrow(
      "Keep every .superseded- and .restored- copy beside the ledger",
    );
    await expect(failure).rejects.not.toThrow("rerun");
  });

  it("refuses two archived events at one position", async () => {
    await expect(
      order(
        [
          { position: 1, item: "A" },
          { position: 1, item: "B" },
        ],
        ["x", "y"],
      ),
    ).rejects.toThrow("an archived event sits at position 1");
  });
});
