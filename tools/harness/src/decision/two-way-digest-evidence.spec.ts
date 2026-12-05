import { beforeEach, describe, expect, it, vi } from "vitest";
import { evidenceLinkOf, evidenceStatusOf } from "../evidence/index.js";
import { parseDeclaration } from "../judge/index.js";
import { repositoryGraphql } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import { readSender } from "../sender/index.js";
import { twoWayDigestItems } from "./two-way-digest.js";
import {
  HEAD,
  OWNER,
  REPO,
  SINCE,
  pull,
  statusesAnswer,
} from "./two-way-digest-support.js";

vi.mock("../evidence/index.js");
vi.mock("../judge/index.js");
vi.mock("../sender/index.js");
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  repositoryGraphql: vi.fn(),
}));

const runner: Runner = { run: vi.fn() };
const statusRead = vi.mocked(repositoryGraphql);
const SECOND = "d".repeat(40);
const COMMAND = `harness decision two-way-digest --since ${SINCE}`;
const commitOf = (oid: string) => ({
  oid,
  status: { contexts: [{ context: "kore/evidence", state: "SUCCESS" }] },
});

function gather(pulls: ReturnType<typeof pull>[]) {
  return twoWayDigestItems({
    since: SINCE,
    owner: OWNER,
    runner,
    repo: REPO,
    defaults: [],
    pulls,
    reverted: new Set(),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseDeclaration).mockReturnValue({
    ok: true,
    pattern: "no-behaviour-change",
    idea: undefined,
    expandStep: undefined,
  });
  vi.mocked(readSender).mockReturnValue(undefined);
  statusRead.mockImplementation(async (_runner, _what, _repo, selection) =>
    statusesAnswer(selection),
  );
  vi.mocked(evidenceStatusOf).mockReturnValue({ sha: HEAD, state: "success" });
  vi.mocked(evidenceLinkOf).mockReturnValue({
    link: "https://github.com/corekraft/kore/pull/2362#evidence",
    reason: undefined,
  });
});

describe("twoWayDigestItems: reading the evidence of each unasked merge", () => {
  it("reads the kore/evidence status of every unasked merged head in one batched query, naming each head by its alias", async () => {
    await gather([
      pull({ number: 2362 }),
      pull({ number: 2363, head: SECOND }),
    ]);
    expect(statusRead).toHaveBeenCalledTimes(1);
    const selection = statusRead.mock.calls[0]?.[3] ?? "";
    expect(selection).toContain(`c0: object(oid: "${HEAD}")`);
    expect(selection).toContain(`c1: object(oid: "${SECOND}")`);
    expect(selection).not.toContain("mutation");
  });

  it("reads at most 50 heads per query, so 51 merges take two queries", async () => {
    const pulls = Array.from({ length: 51 }, (_, index) =>
      pull({
        number: 3000 + index,
        head: (index + 1).toString(16).padStart(40, "0"),
      }),
    );
    await gather(pulls);
    expect(statusRead).toHaveBeenCalledTimes(2);
  });

  it("reads no status for a pull request the owner approved, so no query is sent", async () => {
    const approved = pull({
      reviews: [
        { author: OWNER, state: "APPROVED", at: "2026-11-25T09:00:00Z" },
      ],
    });
    await gather([approved]);
    expect(statusRead).not.toHaveBeenCalled();
  });
});

describe("twoWayDigestItems: the status each merge is resolved with", () => {
  it("hands the resolver the pull request, its merged head, its body, and the status read from its commit", async () => {
    const parsed = { sha: HEAD, state: "success" };
    vi.mocked(evidenceStatusOf).mockReturnValue(parsed);
    await gather([pull()]);
    expect(evidenceStatusOf).toHaveBeenCalledWith(commitOf(HEAD));
    expect(evidenceLinkOf).toHaveBeenCalledWith({
      repo: REPO,
      number: 2362,
      head: HEAD,
      body: "Safety pattern: no-behaviour-change\n",
      status: parsed,
    });
  });
});

describe("twoWayDigestItems: the evidence link on each merge", () => {
  it("carries the link on the item, and no reason, when the resolver gives one", async () => {
    const items = await gather([pull()]);
    expect(items).toEqual([
      expect.objectContaining({
        evidence: "https://github.com/corekraft/kore/pull/2362#evidence",
        evidenceReason: undefined,
      }),
    ]);
  });

  it("carries no link and the resolver's reason on each item when its merge has none", async () => {
    vi.mocked(evidenceLinkOf).mockReturnValue({
      link: undefined,
      reason: "the body has no Evidence section",
    });
    const items = await gather([pull(), pull({ number: 2363 })]);
    expect(items).toEqual([
      expect.objectContaining({
        subject: "PR #2362",
        evidence: undefined,
        evidenceReason: "the body has no Evidence section",
      }),
      expect.objectContaining({
        subject: "PR #2363",
        evidence: undefined,
        evidenceReason: "the body has no Evidence section",
      }),
    ]);
  });
});

describe("twoWayDigestItems: a status read that fails", () => {
  it("refuses with the read's message, naming the first merge in the batch and the rerun, and resolves no link", async () => {
    statusRead.mockResolvedValue(
      "gh the kore/evidence statuses starting at PR #2362 failed: HTTP 502: Bad Gateway. Is gh installed and logged in (gh auth status)?",
    );
    const result = await gather([pull()]);
    expect(result).toBe(
      `gh the kore/evidence statuses starting at PR #2362 failed: HTTP 502: Bad Gateway. Is gh installed and logged in (gh auth status)? Rerun ${COMMAND}.`,
    );
    expect(evidenceLinkOf).not.toHaveBeenCalled();
  });

  it("refuses, naming the merge, when its commit is not in the repository", async () => {
    statusRead.mockResolvedValue({ c0: null });
    const result = await gather([pull()]);
    expect(result).toBe(
      `the kore/evidence status on ${"c".repeat(12)} for PR #2362 cannot be read: its commit is not in ${REPO}. Rerun ${COMMAND}.`,
    );
  });

  it("refuses, naming the merge, when the answer holds no entry for it", async () => {
    statusRead.mockResolvedValue({});
    const result = await gather([pull()]);
    expect(result).toBe(
      `gh returned an unreadable kore/evidence status on ${"c".repeat(12)} for PR #2362. Rerun ${COMMAND}.`,
    );
  });

  it("refuses a merged head that is not a 40-character commit id before any read, saying the head is not one and how to check it", async () => {
    const result = await gather([pull({ head: "abc123" })]);
    expect(result).toBe(
      `PR #2362's merged head abc123 is not a 40-character commit id, so its kore/evidence status cannot be read. Check the head with gh pr view 2362 --json headRefOid, then rerun ${COMMAND}.`,
    );
    expect(statusRead).not.toHaveBeenCalled();
    expect(evidenceLinkOf).not.toHaveBeenCalled();
  });

  it("refuses, naming the merge, when the commit it answers with is not its merged head", async () => {
    statusRead.mockResolvedValue({ c0: commitOf(SECOND) });
    const result = await gather([pull()]);
    expect(result).toBe(
      `gh returned an unreadable kore/evidence status on ${"c".repeat(12)} for PR #2362. Rerun ${COMMAND}.`,
    );
  });
});
