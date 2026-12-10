import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  ghFollowUpReader,
  judgedOf,
  upstreamSample,
  type Judged,
} from "./retro-upstream-sample.js";

const DAY = 24 * 60 * 60 * 1000;
const MERGED = Date.parse("2026-01-03T00:00:00.000Z");
const NOW = MERGED + 30 * DAY;
const after = (days: number) => MERGED + days * DAY;

describe("a would-pass pull request is a false positive when a send-back or a follow-up lands within 14 days of its merge", () => {
  it("counts a judge send-back that lands within 14 days as a false positive", () => {
    expect(judgedOf(MERGED, [after(3)], [], NOW).falsePositive).toBe(true);
  });

  it("counts a revert or fix pull request that lands within 14 days as a false positive", () => {
    expect(judgedOf(MERGED, [], [after(5)], NOW).falsePositive).toBe(true);
  });

  it("does not count a send-back or a follow-up that lands after the 14 days", () => {
    expect(judgedOf(MERGED, [after(15)], [after(20)], NOW).falsePositive).toBe(
      false,
    );
  });
});

describe("a would-pass pull request is clean for the sample only once its 14 days have closed", () => {
  it("does not count a clean would-pass pull request whose 14 days are still open", () => {
    expect(judgedOf(MERGED, [], [], after(10)).clean).toBe(false);
  });

  it("counts a clean would-pass pull request whose 14 days have closed", () => {
    expect(judgedOf(MERGED, [], [], after(15)).clean).toBe(true);
  });

  it("does not count a would-pass pull request clean when its follow-up pull requests could not be read", () => {
    expect(judgedOf(MERGED, [], undefined, NOW).clean).toBe(false);
  });

  it("marks a would-pass pull request unread when its follow-up pull requests could not be read", () => {
    expect(judgedOf(MERGED, [], undefined, NOW).unread).toBe(true);
    expect(judgedOf(MERGED, [], [], NOW).unread).toBe(false);
  });
});

const CLEAN: Judged = { falsePositive: false, clean: true, unread: false };
const FALSE_POSITIVE: Judged = {
  falsePositive: true,
  clean: false,
  unread: false,
};
const UNREAD: Judged = { falsePositive: false, clean: false, unread: true };
const clean = (n: number) => Array.from({ length: n }, () => CLEAN);

describe("the sample of ten is too few until ten clean would-pass pull requests have closed windows", () => {
  it("reports too few with nine clean would-pass pull requests", () => {
    const sample = upstreamSample(clean(9));

    expect(sample.falsePositives).toBe(0);
    expect(sample.sample).toMatch(/^too few: 9 of 10 /);
  });

  it("reports the sample met at ten clean would-pass pull requests with zero false positives", () => {
    expect(upstreamSample(clean(10)).sample).toMatch(/^sample met: 10 /);
  });

  it("reports the sample not met and counts the false positive when one would-pass pull request is one", () => {
    const sample = upstreamSample([...clean(10), FALSE_POSITIVE]);

    expect(sample.falsePositives).toBe(1);
    expect(sample.sample).toMatch(/^1 false positive/);
  });

  it("reports the sample not met when one would-pass pull request has unread follow-ups, even with ten clean", () => {
    const sample = upstreamSample([...clean(10), UNREAD]);

    expect(sample.falsePositives).toBe(0);
    expect(sample.sample).toMatch(/^not met: 1 would-pass pull request/);
  });
});

const runnerReplying = (reply: {
  code: number;
  stdout: string;
  stderr: string;
}) => {
  const run = vi.fn().mockResolvedValue(reply);
  return { run: run as Runner["run"], calls: run };
};

const row = (
  number: number,
  title: string,
  body: string,
  mergedAt: string,
) => ({
  number,
  title,
  body,
  mergedAt,
});

describe("ghFollowUpReader reads the revert and fix pull requests that name a pull request", () => {
  it("returns the merge times of the revert and fix pull requests that name it, and not the pull request itself", async () => {
    const runner = runnerReplying({
      code: 0,
      stdout: JSON.stringify([
        row(50, 'Revert "feat: x (#42)"', "", "2026-01-05T00:00:00.000Z"),
        row(51, "fix(harness): y", "Refs #42", "2026-01-06T00:00:00.000Z"),
        row(42, "fix(harness): the gate (#42)", "", "2026-01-03T00:00:00.000Z"),
        row(53, "fix: w", "Refs #420", "2026-01-07T00:00:00.000Z"),
        row(54, "feat: other", "Refs #42", "2026-01-07T00:00:00.000Z"),
      ]),
      stderr: "",
    });

    const times = await ghFollowUpReader(
      { run: runner.run } as Runner,
      "/repo",
      vi.fn(),
    )(42, MERGED);

    expect(times).toEqual([
      Date.parse("2026-01-05T00:00:00.000Z"),
      Date.parse("2026-01-06T00:00:00.000Z"),
    ]);
  });

  it("searches only the 14 days after the merge, so the search does not reach past the window", async () => {
    const runner = runnerReplying({ code: 0, stdout: "[]", stderr: "" });

    await ghFollowUpReader(
      { run: runner.run } as Runner,
      "/repo",
      vi.fn(),
    )(42, MERGED);

    expect(runner.calls).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining([
        "--search",
        "42 in:title,body merged:2026-01-03..2026-01-17",
      ]),
      { cwd: "/repo" },
    );
  });
});

describe("ghFollowUpReader names each cause it cannot read the follow-ups, and returns no list", () => {
  it("names the pull request and returns no list when gh cannot be read", async () => {
    const runner = runnerReplying({ code: 1, stdout: "", stderr: "HTTP 401" });
    const note = vi.fn();

    const times = await ghFollowUpReader(
      { run: runner.run } as Runner,
      "/repo",
      note,
    )(42, MERGED);

    expect(times).toBeUndefined();
    expect(note).toHaveBeenCalledWith(expect.stringContaining("PR 42"));
    expect(note).toHaveBeenCalledWith(expect.stringContaining("HTTP 401"));
  });

  it("names the gh command to run by hand, not the auth check, when gh prints output that is not a list of pull requests", async () => {
    const runner = runnerReplying({ code: 0, stdout: "not json", stderr: "" });
    const note = vi.fn();

    const times = await ghFollowUpReader(
      { run: runner.run } as Runner,
      "/repo",
      note,
    )(42, MERGED);

    expect(times).toBeUndefined();
    expect(note).toHaveBeenCalledWith(expect.stringContaining("by hand"));
    expect(note).not.toHaveBeenCalledWith(
      expect.stringContaining("gh auth status"),
    );
  });

  it("returns no list and keeps the sample unmet when gh fills its whole page, since a later pull request may name the one read", async () => {
    const page = Array.from({ length: 1000 }, (_, i) =>
      row(1000 + i, "feat: other", "", "2026-01-05T00:00:00.000Z"),
    );
    const runner = runnerReplying({
      code: 0,
      stdout: JSON.stringify(page),
      stderr: "",
    });
    const note = vi.fn();

    const times = await ghFollowUpReader(
      { run: runner.run } as Runner,
      "/repo",
      note,
    )(42, MERGED);

    expect(times).toBeUndefined();
    expect(note).toHaveBeenCalledWith(expect.stringContaining("1000"));
    expect(note).toHaveBeenCalledWith(
      expect.stringMatching(/then rerun the scan\.$/),
    );
  });
});
