import { beforeEach, describe, expect, it, vi } from "vitest";
import { evidenceLinkOf, evidenceStatusOf } from "../evidence/index.js";
import { parseDeclaration } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { readSender } from "../sender/index.js";
import { twoWayDigestItems } from "./two-way-digest.js";
import { HEAD, OWNER, REPO, SINCE, pull } from "./two-way-digest-support.js";

// The gatherer's evidence link: one kore/evidence status read per unasked merge, through the runner, and
// the link or reason the evidence resolver gives for it. The resolver, the status parser, the judge and
// the sender are mocked, so each test sets what they return and asserts only what the gatherer hands them.

vi.mock("../evidence/index.js");
vi.mock("../judge/index.js");
vi.mock("../sender/index.js");

const statusRead = vi.fn<Runner["run"]>();
const runner: Runner = { run: statusRead };
const FAILED_READ = {
  code: 1,
  stdout: "",
  stderr: "HTTP 404: Not Found",
};

/** The gatherer for the given pull requests: the items, or the message of the read that refused. */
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
  statusRead.mockResolvedValue({ code: 0, stdout: "{}", stderr: "" });
  vi.mocked(evidenceStatusOf).mockReturnValue({ sha: HEAD, state: "success" });
  vi.mocked(evidenceLinkOf).mockReturnValue({
    link: "https://github.com/corekraft/kore/pull/2362#evidence",
    reason: undefined,
  });
});

describe("twoWayDigestItems: reading the evidence of each unasked merge", () => {
  it("reads the kore/evidence status on each merged head once per pull request, through a read-only gh api call", async () => {
    const second = "d".repeat(40);
    await gather([
      pull({ number: 2362 }),
      pull({ number: 2363, head: second }),
    ]);
    expect(statusRead).toHaveBeenCalledTimes(2);
    expect(statusRead).toHaveBeenNthCalledWith(1, "gh", [
      "api",
      `repos/${REPO}/commits/${HEAD}/status`,
    ]);
    expect(statusRead).toHaveBeenNthCalledWith(2, "gh", [
      "api",
      `repos/${REPO}/commits/${second}/status`,
    ]);
  });

  it("hands the resolver the pull request, its merged head, its body, and the status parsed from gh's answer", async () => {
    const parsed = { sha: HEAD, state: "success" };
    statusRead.mockResolvedValue({
      code: 0,
      stdout: '{"sha":"x"}',
      stderr: "",
    });
    vi.mocked(evidenceStatusOf).mockReturnValue(parsed);
    await gather([pull()]);
    expect(evidenceStatusOf).toHaveBeenCalledWith({ sha: "x" });
    expect(evidenceLinkOf).toHaveBeenCalledWith({
      repo: REPO,
      number: 2362,
      head: HEAD,
      body: "Safety pattern: no-behaviour-change\n",
      status: parsed,
    });
  });

  it("reads no status for a pull request the owner approved", async () => {
    const approved = pull({
      reviews: [
        { author: OWNER, state: "APPROVED", at: "2026-11-25T09:00:00Z" },
      ],
    });
    await gather([approved]);
    expect(statusRead).not.toHaveBeenCalled();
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

  it("carries no link and the resolver's reason on the item when the merge has none, so the text says none recorded", async () => {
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
  it("refuses with gh's message, naming the pull request and the next step, and resolves no link", async () => {
    statusRead.mockResolvedValue(FAILED_READ);
    const result = await gather([pull()]);
    expect(result).toBe(
      `gh api could not read the kore/evidence status on ${"c".repeat(12)} for PR #2362: HTTP 404: Not Found. Check gh auth status, then rerun harness decision two-way-digest --since ${SINCE}.`,
    );
    expect(evidenceLinkOf).not.toHaveBeenCalled();
  });

  it("refuses, naming the pull request, when the status read prints no JSON", async () => {
    statusRead.mockResolvedValue({ code: 0, stdout: "not json", stderr: "" });
    const result = await gather([pull()]);
    expect(result).toBe(
      `gh returned an unreadable kore/evidence status on ${"c".repeat(12)} for PR #2362. Rerun harness decision two-way-digest --since ${SINCE}.`,
    );
  });
});
