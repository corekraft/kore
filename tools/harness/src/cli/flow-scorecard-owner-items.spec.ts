import { beforeEach, describe, expect, it, vi } from "vitest";
import { inert } from "../goal/index.js";
import { ghJson } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import {
  readOwnerItemsWithoutPage,
  renderOwnerItems,
} from "./flow-scorecard-owner-items.js";

vi.mock("../decision/index.js", () => ({ PAGES_BRANCH: "owner-pages" }));
vi.mock("../goal/index.js", () => ({
  inert: vi.fn((text: string) => text),
}));
vi.mock("../ledger/index.js", () => ({
  ghJson: vi.fn(),
  OWNER_ITEMS_ISSUE: 1923,
}));

const REPO = "o/r";
const RUNNER = {} as Runner;
const url = (number: number) => `https://github.com/o/r/issues/${number}`;

function issue(number: number, labels: string[], title = `title ${number}`) {
  return {
    number,
    title,
    url: url(number),
    labels: labels.map((name) => ({ name })),
  };
}

type Issue = ReturnType<typeof issue>;

let issues: Issue[];
let pages: unknown;

function openIssues(args: readonly string[]): Issue[] {
  const flag = (name: string) => {
    const at = args.indexOf(name);
    return at === -1 ? undefined : args[at + 1];
  };
  const label = flag("--label");
  return issues
    .filter(
      (item) =>
        label === undefined || item.labels.some(({ name }) => name === label),
    )
    .slice(0, Number(flag("--limit")));
}

const page = (name: string) => ({ name, type: "file" });

function read() {
  return readOwnerItemsWithoutPage(RUNNER, REPO);
}

beforeEach(() => {
  vi.clearAllMocks();
  issues = [];
  pages = [];
  vi.mocked(ghJson).mockImplementation(async (_, what, args) =>
    what === "open owner items" ? openIssues(args) : pages,
  );
});

describe("the open owner items that have no decision page", () => {
  it("lists an open owner item that has no page, with its title and link", async () => {
    issues = [issue(101, ["decision:one-way-wait"], "Pick a bucket")];
    pages = [page("100.html")];
    expect(await read()).toEqual({
      count: 1,
      items: [{ number: 101, title: "Pick a bucket", url: url(101) }],
    });
  });

  it("drops an owner item whose page is on owner-pages", async () => {
    issues = [issue(101, ["ready-for-human"])];
    pages = [page("101.html")];
    expect(await read()).toEqual({ count: 0, items: [] });
  });

  it("never counts the inbox issue, even when it carries an owner label", async () => {
    issues = [issue(1923, ["ready-for-human"])];
    expect(await read()).toEqual({ count: 0, items: [] });
  });

  it("drops an open issue that carries neither owner label", async () => {
    issues = [issue(102, ["product-factory"])];
    expect(await read()).toEqual({ count: 0, items: [] });
  });

  it("lists an item that carries both owner labels once", async () => {
    issues = [issue(103, ["decision:one-way-wait", "ready-for-human"])];
    expect(await read()).toEqual({
      count: 1,
      items: [{ number: 103, title: "title 103", url: url(103) }],
    });
  });

  it("asks gh for the open issues once per owner label", async () => {
    await read();
    const labels = vi
      .mocked(ghJson)
      .mock.calls.filter(([, what]) => what === "open owner items")
      .map(([, , args]) => args[args.indexOf("--label") + 1]);
    expect(labels).toEqual(["decision:one-way-wait", "ready-for-human"]);
  });

  it("finds an owner item that sits past the first 1000 open issues", async () => {
    issues = [
      ...Array.from({ length: 1000 }, (_, index) =>
        issue(index + 1, ["product-factory"]),
      ),
      issue(1500, ["ready-for-human"], "Late item"),
    ];
    expect(await read()).toEqual({
      count: 1,
      items: [{ number: 1500, title: "Late item", url: url(1500) }],
    });
  });

  it("reads the pages with a GET of decisions on the owner-pages branch", async () => {
    await read();
    expect(ghJson).toHaveBeenCalledWith(RUNNER, expect.any(String), [
      "api",
      "--method",
      "GET",
      "repos/o/r/contents/decisions?ref=owner-pages",
    ]);
  });

  it("names the cause when the open issue read fails", async () => {
    vi.mocked(ghJson).mockImplementation(async (_, what) =>
      what === "open owner items" ? "gh open owner items failed: boom" : [],
    );
    const found = await read();
    expect(found).toEqual({ error: expect.stringContaining("boom") });
  });
});

describe("the owner-pages read", () => {
  it("names the cause when the pages read fails", async () => {
    vi.mocked(ghJson).mockImplementation(async (_, what) =>
      what === "open owner items" ? [] : "gh decision pages failed: Not Found",
    );
    const found = await read();
    expect(found).toEqual({
      error: expect.stringContaining("restore or create owner-pages"),
    });
  });

  it("keeps the cause of a pages read that is not a missing branch", async () => {
    vi.mocked(ghJson).mockImplementation(async (_, what) =>
      what === "open owner items"
        ? []
        : "gh decision pages failed: API rate limit exceeded",
    );
    const found = await read();
    expect(found).toEqual({
      error: "gh decision pages failed: API rate limit exceeded",
    });
  });

  it("refuses a full page of one owner label, since that list may be short", async () => {
    issues = Array.from({ length: 1000 }, (_, index) =>
      issue(index + 1, ["decision:one-way-wait"]),
    );
    const found = await read();
    expect(found).toEqual({
      error: expect.stringContaining(
        "1000 open issues with the label decision:one-way-wait",
      ),
    });
  });

  it("refuses a pages read of 1000 entries, since the list may be short", async () => {
    pages = Array.from({ length: 1000 }, (_, index) => page(`${index}.html`));
    const found = await read();
    expect(found).toEqual({ error: expect.stringContaining("1000") });
  });
});

describe("the owner-items lines in the scorecard block", () => {
  const item = { number: 101, title: "Pick a bucket", url: url(101) };

  it("says none when no open owner item lacks a page", () => {
    expect(renderOwnerItems({ count: 0, items: [] }, false)).toBe(
      "Open owner items with no decision page: none.",
    );
  });

  it("prints the count, then one line per item with its title and link", () => {
    expect(renderOwnerItems({ count: 1, items: [item] }, false)).toBe(
      `Open owner items with no decision page: 1\n- #101 Pick a bucket: ${url(101)}`,
    );
  });

  it("the short form lists item numbers only", () => {
    const shorter = renderOwnerItems(
      { count: 2, items: [item, { ...item, number: 102 }] },
      true,
    );
    expect(shorter).toBe(
      "Open owner items with no decision page: 2\n  - #101, #102",
    );
  });

  it("writes each title as escaped, never as the raw text", () => {
    vi.mocked(inert).mockReturnValueOnce("ESCAPED TITLE");
    const text = renderOwnerItems({ count: 1, items: [item] }, false);
    expect(inert).toHaveBeenCalledWith("Pick a bucket");
    expect(text).toContain("ESCAPED TITLE");
    expect(text).not.toContain("Pick a bucket");
  });
});
