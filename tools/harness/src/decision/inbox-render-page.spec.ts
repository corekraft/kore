import { describe, expect, it } from "vitest";
import { renderInbox, type InboxItem } from "./inbox-render.js";

const TODAY = "2026-12-07";
const PAGE = "https://corekraft.github.io/kore/decisions/2250.html";

const ONE_WAY: InboxItem = {
  route: "one-way",
  issue: 2250,
  title: "Pick the store",
  opened: "2026-12-01",
  unblocks: 2,
  counter: { kind: "none" },
};

describe("renderInbox: the decision page of a one-way item", () => {
  it("prints the page's link on its own line under a one-way item that has a page", () => {
    const text = renderInbox({
      today: TODAY,
      items: [{ ...ONE_WAY, page: PAGE }],
      counterOn: false,
    });
    expect(text).toContain(`\n  Decision page: ${PAGE}`);
  });

  it("prints no page line under a one-way item with no page", () => {
    const text = renderInbox({
      today: TODAY,
      items: [ONE_WAY],
      counterOn: false,
    });
    expect(text).not.toContain("Decision page:");
  });
});
