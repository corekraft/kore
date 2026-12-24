import { describe, expect, it, vi } from "vitest";
import { gatherExpandStep } from "./expand-gather.js";
import { readExpandStep } from "./expand-step.js";
import type { Api } from "./manifest-source.js";

vi.mock("./expand-step.js");

const OWNER = "junners";
const HEAD_COMMITTED = "2026-11-14T16:00:00Z";
const DECLARED = { idea: "502", expandStep: 547 };
const REPO = "junners/corekraft";
const READ = {
  pr: 584,
  expandPr: 547,
  idea: "502",
  headCommittedAt: HEAD_COMMITTED,
  reviewers: [OWNER],
  repo: REPO,
  trust: undefined,
};

describe("gatherExpandStep hands a contract's declared expand step to the reader", () => {
  it("reads the declared expand PR and idea, with the head commit time and reviewers, through the caller's gh api and its REST read", async () => {
    const api = vi.fn<Api>();
    const rest = vi.fn<Api>();
    vi.mocked(readExpandStep).mockResolvedValue({ result: "pass" });
    await gatherExpandStep({
      api,
      rest,
      pr: 584,
      view: { headCommittedAt: HEAD_COMMITTED },
      reviewers: [OWNER],
      repo: REPO,
      trust: undefined,
      declared: DECLARED,
    });
    expect(readExpandStep).toHaveBeenCalledExactlyOnceWith(api, READ, rest);
  });

  it("returns the reader's check as it is, with its detail", async () => {
    vi.mocked(readExpandStep).mockResolvedValue({
      result: "missing",
      detail: "no proof",
    });
    await expect(
      gatherExpandStep({
        api: vi.fn<Api>(),
        rest: vi.fn<Api>(),
        pr: 584,
        view: { headCommittedAt: HEAD_COMMITTED },
        reviewers: [OWNER],
        repo: REPO,
        trust: undefined,
        declared: DECLARED,
      }),
    ).resolves.toEqual({ result: "missing", detail: "no proof" });
  });

  it("passes no head time to the reader when the PR lists no commit", async () => {
    vi.mocked(readExpandStep).mockResolvedValue({ result: "missing" });
    await gatherExpandStep({
      api: vi.fn<Api>(),
      rest: vi.fn<Api>(),
      pr: 584,
      view: { headCommittedAt: undefined },
      reviewers: [OWNER],
      repo: REPO,
      trust: undefined,
      declared: DECLARED,
    });
    expect(readExpandStep).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      expect.objectContaining({ headCommittedAt: undefined }),
      expect.anything(),
    );
  });

  it("reads gh only through the reader, never with its own call", async () => {
    const api = vi.fn<Api>();
    const rest = vi.fn<Api>();
    vi.mocked(readExpandStep).mockResolvedValue({ result: "pass" });
    await gatherExpandStep({
      api,
      rest,
      pr: 584,
      view: { headCommittedAt: HEAD_COMMITTED },
      reviewers: [OWNER],
      repo: REPO,
      trust: undefined,
      declared: DECLARED,
    });
    expect(api).not.toHaveBeenCalled();
  });
});
