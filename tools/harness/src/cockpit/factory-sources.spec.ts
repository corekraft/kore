import { describe, expect, it } from "vitest";
import { hostRowsOf, waitingOf, type WaitingItem } from "./factory-sources.js";

const REPO = "https://github.com/corekraft/kore";

const waiting = (
  number: number,
  more: Partial<WaitingItem> = {},
): WaitingItem => ({
  title: `invented item ${number}`,
  url: `${REPO}/issues/${number}`,
  state: "OPEN",
  labels: { nodes: [{ name: "ready-for-human" }] },
  ...more,
});

const terminal = (id: string, more = {}) => ({
  id,
  state: "live" as const,
  labels: {},
  cwd: "/",
  ...more,
});

describe("the wait on the owner", () => {
  it("takes the open issues and pull requests with the label, oldest first", () => {
    const pull = waiting(31, { url: `${REPO}/pull/31` });

    expect(waitingOf([pull, waiting(7)])).toEqual({
      owner: [
        { text: "invented item 7", url: `${REPO}/issues/7` },
        { text: "invented item 31", url: `${REPO}/pull/31` },
      ],
      titles: ["invented item 7", "invented item 31"],
    });
  });

  it.each([
    { url: "https://github.com/invented/other/issues/5" },
    { url: `${REPO}/discussions/5` },
    { url: `${REPO}/issues/5#issuecomment-1` },
    { url: "lanes/handoff/invented-asks.md" },
    { labels: { nodes: [{ name: "ready-for-agent" }] } },
    { state: "CLOSED" },
  ])("refuses an item from any other source: %j", (other) => {
    expect(waitingOf([waiting(7), waiting(5, other)])).toBe(
      "Waiting item 2 is not an open issue or pull request of corekraft/kore with the label `ready-for-human`, so no record is built. The factory record takes a waiting item from no other source. List the allowed items with `gh issue list --repo corekraft/kore --label ready-for-human` and `gh pr list --repo corekraft/kore --label ready-for-human`.",
    );
  });

  it("keeps the 10 oldest items, cuts each title to 80 characters and keeps the whole title for the checks", () => {
    const title = `${"long ".repeat(20)}end`;
    const items = Array.from({ length: 12 }, (_, i) =>
      waiting(12 - i, { title }),
    );

    const read = waitingOf(items);

    const taken = typeof read === "string" ? { owner: [], titles: [] } : read;
    expect(taken.owner.map((each) => each.url)).toEqual(
      Array.from({ length: 10 }, (_, i) => `${REPO}/issues/${i + 1}`),
    );
    expect(taken.owner[0]?.text).toBe(title.slice(0, 80));
    expect(taken.titles).toEqual(Array.from({ length: 10 }, () => title));
  });

  it("leaves a link that the cut breaks out of the sent title, and keeps the whole title for the checks", () => {
    const words = "word ".repeat(12);
    const title = `${words}${REPO}/issues/5`;

    expect(waitingOf([waiting(7, { title })])).toMatchObject({
      owner: [{ text: words.trim() }],
      titles: [title],
    });
  });
});

describe("the terminal hosts", () => {
  it("names only kore-agent-runner and labels each other host, this one too, so no machine name leaves", () => {
    const terminals = [
      terminal("zed-invented-laptop/t1", { status: "working" }),
      terminal("t2", { status: "done" }),
      terminal("t3"),
      terminal("t4", { state: "finished", status: "working" }),
      terminal("kore-agent-runner/t5"),
    ];

    expect(hostRowsOf(terminals, "ada-invented-laptop")).toEqual([
      { host: "kore-agent-runner", live: 1, working: 0 },
      { host: "other-1", live: 2, working: 0 },
      { host: "other-2", live: 1, working: 1 },
    ]);
  });

  it("adds up the hosts that do not fit in the 4 rows of the record", () => {
    const remote = ["a", "b", "c", "d", "e"].map((host) =>
      terminal(`${host}/t1`, { status: "working" }),
    );

    expect(
      hostRowsOf([terminal("t0"), ...remote], "kore-agent-runner"),
    ).toEqual([
      { host: "kore-agent-runner", live: 1, working: 0 },
      { host: "other-1", live: 1, working: 1 },
      { host: "other-2", live: 1, working: 1 },
      { host: "other-rest", live: 3, working: 3 },
    ]);
  });
});
