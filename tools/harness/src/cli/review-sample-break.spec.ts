import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SampleBreak } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { BREAK_TITLE, BreakFiler } from "./review-sample-break.js";

vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));

const ROOT = "/repo";
const ISSUE = "https://github.com/corekraft/kore/issues/12";
const ENV = { KORE_ROLE: "factory-lead", KORE_AGENT: "lead-a" };
const BREAK: SampleBreak = {
  pr: 7,
  title: "Light merge 7",
  url: "https://github.com/corekraft/kore/pull/7",
  findings: ["a rule break"],
};
const MEASURE = { sampled: 60, ruleBreaks: 2, limitPassed: true };

function runnerWith(stdout = `${ISSUE}\n`, code = 0) {
  return vi.fn(async () => ({ code, stderr: "", stdout }));
}

function filerOf(runner: ReturnType<typeof runnerWith>): BreakFiler {
  return new BreakFiler({ run: runner } as unknown as Runner, ROOT, ENV);
}

beforeEach(() => {
  vi.mocked(signedBody).mockImplementation((_env, _command, body) => ({
    body,
  }));
});

describe("the break filer signs the break issue", () => {
  it("signs the issue body with the sender of its session, and files the signed body", async () => {
    vi.mocked(signedBody).mockReturnValueOnce({ body: "signed issue body" });
    const runner = runnerWith();
    await filerOf(runner).fileIssue([BREAK], MEASURE);

    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "review sample",
      expect.stringContaining("[Light merge 7]"),
    );
    expect(runner).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "create",
        "--title",
        BREAK_TITLE,
        "--body",
        "signed issue body",
      ],
      { cwd: ROOT },
    );
  });

  it("refuses to file the break issue when signing it refuses, and runs no gh command", async () => {
    vi.mocked(signedBody).mockReturnValueOnce({
      error:
        "KORE_AGENT is not set, so the sender line cannot name the session.",
    });
    const runner = runnerWith();

    await expect(filerOf(runner).fileIssue([BREAK], MEASURE)).rejects.toThrow(
      "KORE_AGENT is not set",
    );
    expect(runner).not.toHaveBeenCalled();
  });
});

describe("the break filer names the breaking merges and the measure", () => {
  it("files an issue that names each breaking merge and the measure", async () => {
    const runner = runnerWith();
    const url = await filerOf(runner).fileIssue([BREAK], MEASURE);

    expect(url).toBe(ISSUE);
    expect(runner).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "create",
        "--title",
        BREAK_TITLE,
        "--body",
        expect.stringContaining(
          "[Light merge 7](https://github.com/corekraft/kore/pull/7): a rule break",
        ),
      ],
      { cwd: ROOT },
    );
    expect(runner).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "create",
        "--title",
        BREAK_TITLE,
        "--body",
        expect.stringContaining("2 rule breaks in 60 sampled light merges"),
      ],
      { cwd: ROOT },
    );
  });

  it("refuses when gh prints no issue URL", async () => {
    const runner = runnerWith("");

    await expect(filerOf(runner).fileIssue([BREAK], MEASURE)).rejects.toThrow(
      "Search the open issues titled",
    );
  });

  it("refuses when gh fails to create the issue, and says to fix it and rerun", async () => {
    const runner = runnerWith("", 1);

    await expect(filerOf(runner).fileIssue([BREAK], MEASURE)).rejects.toThrow(
      /`gh issue` failed.*Fix that, then run the sample again/,
    );
  });
});
