import { beforeEach, describe, expect, it, vi } from "vitest";
import { ghJson, repositoryGraphql } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import { pagelessOf } from "./decision-pageless.js";
import {
  readOwnerLabelled,
  readPagedNumbers,
} from "./flow-scorecard-owner-items.js";
import {
  bodyEditedAt,
  listedPagesOf,
  pageStateReader,
} from "./decision-page-state.js";

vi.mock("../decision/index.js", () => ({ PAGES_BRANCH: "owner-pages" }));
vi.mock("../ledger/index.js", () => ({
  ghJson: vi.fn(),
  repositoryGraphql: vi.fn(),
}));
vi.mock("./flow-scorecard-owner-items.js", () => ({
  readOwnerLabelled: vi.fn(),
  readPagedNumbers: vi.fn(),
}));
vi.mock("./decision-pageless.js", () => ({ pagelessOf: vi.fn() }));

const REPO = "o/r";
const RUNNER = {} as Runner;
const ISSUE = 3459;
const COMMITTED = "2026-12-06T10:00:00Z";

let paged: Set<number> | string;
let commits: unknown;
let repository: unknown;

function reader() {
  return pageStateReader(RUNNER, REPO);
}

function arrange(body: { createdAt: string; lastEditedAt: string | null }) {
  repository = { issue: body };
}

beforeEach(() => {
  vi.clearAllMocks();
  paged = new Set([ISSUE]);
  commits = [{ commit: { committer: { date: COMMITTED } } }];
  repository = {
    issue: { createdAt: "2026-12-01T00:00:00Z", lastEditedAt: null },
  };
  vi.mocked(readPagedNumbers).mockImplementation(async () => paged);
  vi.mocked(ghJson).mockImplementation(async () => commits);
  vi.mocked(repositoryGraphql).mockImplementation(
    async () => repository as Record<string, unknown> | string,
  );
});

describe("the state of an issue's decision page", () => {
  it("is missing when owner-pages holds no decisions/<issue>.html", async () => {
    paged = new Set([1, 2]);
    expect(await reader()(ISSUE)).toEqual({ state: "missing" });
  });

  it("does not read the commit or the body when the page is missing", async () => {
    paged = new Set();
    await reader()(ISSUE);
    expect(ghJson).not.toHaveBeenCalled();
    expect(repositoryGraphql).not.toHaveBeenCalled();
  });

  it("is current when the body was last edited before the page's last commit", async () => {
    arrange({
      createdAt: "2026-12-01T00:00:00Z",
      lastEditedAt: "2026-12-05T09:00:00Z",
    });
    expect(await reader()(ISSUE)).toEqual({ state: "current" });
  });

  it("is current when the body edit and the page commit are the same moment", async () => {
    arrange({ createdAt: "2026-12-01T00:00:00Z", lastEditedAt: COMMITTED });
    expect(await reader()(ISSUE)).toEqual({ state: "current" });
  });

  it("is stale when the body was edited after the page's last commit", async () => {
    arrange({
      createdAt: "2026-12-01T00:00:00Z",
      lastEditedAt: "2026-12-07T08:00:00Z",
    });
    expect(await reader()(ISSUE)).toEqual({ state: "stale" });
  });

  it("reads the body's creation time when the body was never edited, so a body created after the page is stale", async () => {
    arrange({ createdAt: "2026-12-07T08:00:00Z", lastEditedAt: null });
    expect(await reader()(ISSUE)).toEqual({ state: "stale" });
  });

  it("ignores the time of comments and labels, which the issue's updated time would count", async () => {
    arrange({ createdAt: "2026-12-01T00:00:00Z", lastEditedAt: null });
    expect(await reader()(ISSUE)).toEqual({ state: "current" });
    expect(repositoryGraphql).toHaveBeenCalledWith(
      RUNNER,
      expect.any(String),
      REPO,
      expect.stringContaining("lastEditedAt"),
    );
  });

  it("reads the last commit of the page on owner-pages, one per issue", async () => {
    arrange({ createdAt: "2026-12-01T00:00:00Z", lastEditedAt: null });
    await reader()(ISSUE);
    expect(ghJson).toHaveBeenCalledWith(RUNNER, expect.any(String), [
      "api",
      "--method",
      "GET",
      `repos/${REPO}/commits?sha=owner-pages&path=decisions/${ISSUE}.html&per_page=1`,
    ]);
  });

  it("reads the owner-pages listing once for every issue a reader checks", async () => {
    arrange({ createdAt: "2026-12-01T00:00:00Z", lastEditedAt: null });
    const check = reader();
    await check(ISSUE);
    await check(ISSUE);
    expect(readPagedNumbers).toHaveBeenCalledTimes(1);
  });

  it("makes no GitHub call when the reader is built but never asked", () => {
    reader();
    expect(readPagedNumbers).not.toHaveBeenCalled();
    expect(ghJson).not.toHaveBeenCalled();
  });
});

describe("a state that cannot be read", () => {
  it("is unknown with the cause when the owner-pages listing fails", async () => {
    paged = "gh decision pages on owner-pages failed: nope.";
    expect(await reader()(ISSUE)).toEqual({
      state: "unknown",
      cause: "gh decision pages on owner-pages failed: nope.",
    });
  });

  it("is unknown with the cause when the commit read fails", async () => {
    commits = "gh last commit failed: rate limited.";
    arrange({ createdAt: "2026-12-01T00:00:00Z", lastEditedAt: null });
    expect(await reader()(ISSUE)).toEqual({
      state: "unknown",
      cause: "gh last commit failed: rate limited.",
    });
  });

  it("is unknown, never current, when the page has no commit to date", async () => {
    commits = [];
    arrange({ createdAt: "2026-12-01T00:00:00Z", lastEditedAt: null });
    expect(await reader()(ISSUE)).toMatchObject({ state: "unknown" });
  });

  it("is unknown with the cause when the body read fails", async () => {
    repository = "gh issue body edit could not be read: nope.";
    expect(await reader()(ISSUE)).toEqual({
      state: "unknown",
      cause: "gh issue body edit could not be read: nope.",
    });
  });

  it("is unknown when the body read has no creation time", async () => {
    arrange({ createdAt: "", lastEditedAt: null });
    expect(await reader()(ISSUE)).toMatchObject({ state: "unknown" });
  });
});

describe("the body time a publish records on the page", () => {
  it("is the body's last edit when the body was edited", async () => {
    arrange({
      createdAt: "2026-12-01T00:00:00Z",
      lastEditedAt: "2026-12-07T10:00:00Z",
    });
    expect(await bodyEditedAt(RUNNER, REPO, ISSUE)).toBe(
      "2026-12-07T10:00:00Z",
    );
  });

  it("is the creation time when the body was never edited", async () => {
    arrange({ createdAt: "2026-12-01T00:00:00Z", lastEditedAt: null });
    expect(await bodyEditedAt(RUNNER, REPO, ISSUE)).toBe(
      "2026-12-01T00:00:00Z",
    );
  });

  it("is an error naming the cause when the body cannot be read, so publish refuses", async () => {
    repository = "gh issue body edit could not be read: nope.";
    expect(await bodyEditedAt(RUNNER, REPO, ISSUE)).toEqual({
      error: "gh issue body edit could not be read: nope.",
    });
  });

  it("is an error when the body has neither time", async () => {
    arrange({ createdAt: "", lastEditedAt: null });
    expect(await bodyEditedAt(RUNNER, REPO, ISSUE)).toHaveProperty("error");
  });
});

describe("the pages the inbox lists once for one run", () => {
  const RUN = { checks: [], withheld: [], incomplete: [] };

  it("is an error naming the cause when the owner-pages listing fails", async () => {
    paged = "gh decision pages on owner-pages failed: nope.";
    expect(await listedPagesOf(RUNNER, REPO)).toEqual({
      error: "gh decision pages on owner-pages failed: nope.",
    });
  });

  it("reads each item's state and the list of items with no page from the same one listing", async () => {
    paged = new Set([1]);
    vi.mocked(pagelessOf).mockResolvedValue({ items: [], unknown: [] });
    const pages = await listedPagesOf(RUNNER, REPO);
    if ("error" in pages) {
      throw new Error(pages.error);
    }

    expect(await pages.pageState(ISSUE)).toEqual({ state: "missing" });
    expect(await pages.pageless(RUN)).toEqual({ items: [], unknown: [] });

    const [labelled, pageOf, run] = vi.mocked(pagelessOf).mock.calls[0] ?? [];
    await labelled?.();
    expect(readOwnerLabelled).toHaveBeenCalledWith(RUNNER, REPO);
    expect(await pageOf?.(1)).not.toEqual({ state: "missing" });
    expect(run).toBe(RUN);
    expect(readPagedNumbers).toHaveBeenCalledTimes(1);
  });
});
