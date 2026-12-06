import { beforeEach, describe, expect, it, vi } from "vitest";
import { repositoryGraphql } from "../ledger/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import {
  DONE_AT,
  ITEMS,
  MERGE,
  failed,
  itemsRepository,
  ok,
  runnerWith,
} from "./flow-ladder-facts-support.js";
import {
  LadderReadError,
  readItems,
  readReverts,
  repoOf,
} from "./flow-ladder-github.js";

vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  repositoryGraphql: vi.fn(),
}));

const REPO = "corekraft/kore";
const SHA = "3333333333333333333333333333333333333333";
const REVERT_AT = "2026-12-05T09:00:00.000Z";
const OPEN_ISSUE = {
  __typename: "Issue",
  state: "OPEN",
  closedAt: null,
  labels: { totalCount: 0, nodes: [] },
};

beforeEach(() => {
  vi.mocked(repositoryGraphql).mockReset();
  vi.mocked(repositoryGraphql).mockImplementation(
    async (_runner, _what, _repo, selection) => itemsRepository(selection),
  );
});

describe("readItems: each listed item's facts", () => {
  it("maps each item to its shape role, its done date, and a pull request's merge commit", async () => {
    const items = await readItems(
      runnerWith({}),
      REPO,
      [2278, 2343, 2400, 2401, 2402],
    );

    expect(items).toEqual(
      new Map([
        [
          2278,
          {
            role: "implementation",
            doneAt: new Date(DONE_AT),
            mergeCommit: MERGE,
          },
        ],
        [2343, { role: "decision", doneAt: new Date(DONE_AT) }],
        [2400, { role: "decision", doneAt: undefined }],
        [2401, { role: "contract", doneAt: undefined }],
        [2402, { role: undefined, doneAt: new Date(DONE_AT) }],
      ]),
    );
  });

  it("reads the items in one query for each fifty of them, so fifty-one take two", async () => {
    const numbers = Array.from({ length: 51 }, (_, index) => index + 1);
    const every = Object.fromEntries(
      numbers.map((number) => [number, OPEN_ISSUE]),
    );
    vi.mocked(repositoryGraphql).mockImplementation(
      async (_runner, _what, _repo, selection) =>
        itemsRepository(selection, every),
    );

    const items = await readItems(runnerWith({}), REPO, numbers);

    expect(items.size).toBe(51);
    expect(vi.mocked(repositoryGraphql)).toHaveBeenCalledTimes(2);
  });

  it("reads no item, and makes no query, for an empty list", async () => {
    expect(await readItems(runnerWith({}), REPO, [])).toEqual(new Map());
    expect(vi.mocked(repositoryGraphql)).not.toHaveBeenCalled();
  });

  it("refuses with gh's reason when the query fails, naming the first listed item", async () => {
    vi.mocked(repositoryGraphql).mockResolvedValue(
      "gh the listed items starting at #2278 failed: HTTP 500.",
    );

    await expect(readItems(runnerWith({}), REPO, [2278])).rejects.toThrow(
      new LadderReadError(
        "gh the listed items starting at #2278 failed: HTTP 500.",
      ),
    );
  });
});

describe("readItems: an answer that leaves an item out, or runs past its labels", () => {
  it("refuses, naming the item, when GraphQL returns no issue or pull request for it", async () => {
    vi.mocked(repositoryGraphql).mockImplementation(
      async (_runner, _what, _repo, selection) =>
        itemsRepository(selection, { 2278: ITEMS[2278] }),
    );

    await expect(readItems(runnerWith({}), REPO, [2278, 2343])).rejects.toThrow(
      "Issue #2343 was not found in corekraft/kore. Check the number and the repository, then rerun.",
    );
  });

  it("refuses, naming the item, when its labels run past the first hundred", async () => {
    const labels = {
      totalCount: 101,
      nodes: Array.from({ length: 100 }, (_, index) => ({
        name: `label-${index}`,
      })),
    };
    vi.mocked(repositoryGraphql).mockImplementation(
      async (_runner, _what, _repo, selection) =>
        itemsRepository(selection, { 2278: { ...ITEMS[2278], labels } }),
    );

    await expect(readItems(runnerWith({}), REPO, [2278])).rejects.toThrow(
      "#2278 has 101 labels, more than the 100 the harness reads, so its shape label cannot be read: cut #2278 to 100 labels or fewer, then rerun the command.",
    );
  });
});

describe("repoOf: the repository the checkout names", () => {
  it("returns the name gh prints", async () => {
    const runner = runnerWith({
      "gh repo view --json nameWithOwner": ok(
        JSON.stringify({ nameWithOwner: REPO }),
      ),
    });
    expect(await repoOf(runner, "/repo")).toBe(REPO);
  });

  it("keeps gh's reason and the auth hint when gh is not logged in", async () => {
    const runner = runnerWith({
      "gh repo view --json nameWithOwner": failed(
        "  To get started with GitHub CLI, please run:  gh auth login\n",
      ),
    });
    await expect(repoOf(runner, "/repo")).rejects.toThrow(
      "gh could not tell which repository this is: To get started with GitHub CLI, please run:  gh auth login. Check `gh auth status` and run it inside the repository, then rerun.",
    );
  });

  it("calls an answer with no repository name unreadable", async () => {
    const runner = runnerWith({
      "gh repo view --json nameWithOwner": ok("{}"),
    });
    await expect(repoOf(runner, "/repo")).rejects.toThrow(
      "gh returned an unreadable answer for the repository name; rerun the command.",
    );
  });
});

describe("readReverts: the commit each revert on main names", () => {
  const events = [
    {
      kind: "main.revert",
      id: `github:main.revert:${SHA}`,
      occurredAt: REVERT_AT,
    },
  ] as unknown as LedgerEvent[];
  const commit = `repos/${REPO}/commits/${SHA}`;

  it("ties each revert to the commit it reverts, read from the commit message, and books when it landed", async () => {
    const runner = runnerWith({
      [`gh api --method GET ${commit}`]: ok(
        JSON.stringify({
          commit: {
            message: `Revert "feat: a change (#2278)"\n\nThis reverts commit ${MERGE}.`,
          },
        }),
      ),
    });

    expect(await readReverts(runner, "/repo", REPO, events)).toEqual([
      { reverted: MERGE, at: new Date(REVERT_AT) },
    ]);
  });

  it("leaves out a revert whose commit message names no commit it reverts", async () => {
    const runner = runnerWith({
      [`gh api --method GET ${commit}`]: ok(
        JSON.stringify({ commit: { message: "Revert a change by hand" } }),
      ),
    });

    expect(await readReverts(runner, "/repo", REPO, events)).toEqual([]);
  });
});
