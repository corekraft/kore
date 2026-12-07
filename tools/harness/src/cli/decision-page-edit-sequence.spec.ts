import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderPage } from "../decision/index.js";
import { ghJson, repositoryGraphql } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import { bodyEditedAt, pageStateReader } from "./decision-page-state.js";
import { readPagedNumbers } from "./flow-scorecard-owner-items.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  renderPage: vi.fn(
    (_content: unknown, _issue: string, edited?: string) =>
      `page edited=${edited ?? "none"}`,
  ),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  ghJson: vi.fn(),
  repositoryGraphql: vi.fn(),
}));
vi.mock("./flow-scorecard-owner-items.js", () => ({
  readPagedNumbers: vi.fn(),
}));

const RUNNER = {} as Runner;
const REPO = "o/r";
const ISSUE = 3459;
const CREATED = "2026-12-01T00:00:00Z";

interface World {
  edited: string | null;
  branch?: { html: string; committedAt: string };
}

let world: World;

function publish(): void {
  const edited = world.edited ?? CREATED;
  const html = renderPage({} as never, String(ISSUE), edited);
  if (world.branch?.html !== html) {
    world.branch = { html, committedAt: "" };
  }
}

const committedAt = (value: string) => {
  if (world.branch !== undefined) {
    world.branch.committedAt = value;
  }
};

beforeEach(() => {
  vi.clearAllMocks();
  world = { edited: null };
  vi.mocked(readPagedNumbers).mockResolvedValue(new Set([ISSUE]));
  vi.mocked(repositoryGraphql).mockImplementation(async () => ({
    issue: { createdAt: CREATED, lastEditedAt: world.edited },
  }));
  vi.mocked(ghJson).mockImplementation(async () =>
    world.branch === undefined
      ? []
      : [{ commit: { committer: { date: world.branch.committedAt } } }],
  );
});

describe("a page goes stale after its body is edited, and current once publish commits it", () => {
  it("is stale after an edit, and current again after publish, with the same JSON file", async () => {
    const reader = pageStateReader(RUNNER, REPO);

    world.edited = null;
    publish();
    committedAt("2026-12-02T10:00:00Z");
    expect(await reader(ISSUE)).toEqual({ state: "current" });

    world.edited = "2026-12-03T08:00:00Z";
    expect(await reader(ISSUE)).toEqual({ state: "stale" });

    publish();
    committedAt("2026-12-03T09:00:00Z");
    expect(await reader(ISSUE)).toEqual({ state: "current" });
  });

  it("writes no commit when the body is unchanged, so the page stays as it was", async () => {
    world.edited = null;
    publish();
    const first = world.branch;
    publish();
    expect(world.branch).toBe(first);
  });

  it("publishes the edited body time, read from the same issue the page is for", async () => {
    world.edited = "2026-12-03T08:00:00Z";
    expect(await bodyEditedAt(RUNNER, REPO, ISSUE)).toBe(
      "2026-12-03T08:00:00Z",
    );
  });
});
