import { describe, expect, it } from "vitest";
import type { PageState } from "../decision/index.js";
import { pagelessOf } from "./decision-pageless.js";
import type { OwnerLabelledItem } from "./flow-scorecard-owner-items.js";

function labelled(number: number, label: string): OwnerLabelledItem {
  return {
    number,
    title: `Item ${number}`,
    url: `https://github.com/o/r/issues/${number}`,
    label,
  };
}

function pagesAre(states: Record<number, PageState["state"]>) {
  return async (issue: number): Promise<PageState> =>
    ({
      state: states[issue] ?? "missing",
    }) as PageState;
}

describe("the items with no current decision page, for the inbox to list", () => {
  it("lists each labelled item whose page is not current, with the label it carries", async () => {
    const read = await pagelessOf(
      async () => [
        labelled(2303, "decision:one-way-wait"),
        labelled(2302, "ready-for-human"),
        labelled(2304, "ready-for-human"),
      ],
      pagesAre({ 2304: "current" }),
    );

    expect(read).toEqual({
      items: [
        { number: 2302, label: "ready-for-human" },
        { number: 2303, label: "decision:one-way-wait" },
      ],
    });
  });

  it("lists a stale page too, since a stale page is not current", async () => {
    expect(
      await pagelessOf(
        async () => [labelled(2305, "ready-for-human")],
        pagesAre({ 2305: "stale" }),
      ),
    ).toEqual({ items: [{ number: 2305, label: "ready-for-human" }] });
  });

  it("lists an item whose page state cannot be read, since it has no current page", async () => {
    expect(
      await pagelessOf(
        async () => [labelled(2307, "ready-for-human")],
        async () => ({ state: "unknown", cause: "gh failed" }),
      ),
    ).toEqual({ items: [{ number: 2307, label: "ready-for-human" }] });
  });

  it("reports a failed read as an error, and never as an empty list", async () => {
    expect(
      await pagelessOf(
        async () => ({ error: "gh could not list the issues" }),
        pagesAre({}),
      ),
    ).toEqual({ error: "gh could not list the issues" });
  });

  it("lists nothing when every labelled item has a current page", async () => {
    expect(
      await pagelessOf(
        async () => [labelled(2306, "ready-for-human")],
        pagesAre({ 2306: "current" }),
      ),
    ).toEqual({ items: [] });
  });
});
