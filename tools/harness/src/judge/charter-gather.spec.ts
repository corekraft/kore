import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { guardCharter } from "./charter-gather.js";
import { charterReview } from "./charter.js";
import { view as prView } from "./checks-support.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import type { Api } from "./manifest-source.js";
import type { Report } from "./precheck.js";
import { fakeDeps } from "./precheck-support.js";
import { apiFor, gh, readDiff, readPr } from "./pr-read.js";

vi.mock("./charter.js");
vi.mock("./diff.js");
vi.mock("./pr-read.js");

const context: CommandContext = {
  json: false,
  options: {},
  deps: fakeDeps({ run: vi.fn() }),
};
const target = { root: "/repo", repo: "o/r", owner: "owner" };
const view = prView({ headSha: "head", baseSha: "base" });
const api = vi.fn<Api>();
const files: ChangedFile[] = [
  {
    path: "a.ts",
    previousPath: "a.ts",
    status: "modified",
    deleted: false,
    added: [],
    addedLines: [],
    removed: 0,
    netRemoved: 0,
    after: [],
    trail: [],
  },
];
const undeclared: Report = {
  pr: 42,
  ok: false,
  reviewers: [],
  pattern: undefined,
  idea: undefined,
  declaration: { ok: false },
};
const report: Report = {
  ...undeclared,
  ok: true,
  head: "head",
  declaration: { ok: true },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readPr).mockResolvedValue(view);
  vi.mocked(readDiff).mockResolvedValue({ text: "diff", local: true });
  vi.mocked(parseDiff).mockReturnValue(files);
  vi.mocked(apiFor).mockReturnValue(api);
  vi.mocked(charterReview).mockResolvedValue({ result: "pass" });
});

describe("guardCharter", () => {
  it("reviews the PR's own files and records a passing review", async () => {
    expect(await guardCharter(context, target, report)).toEqual({
      ...report,
      charter: { result: "pass" },
    });
    expect(parseDiff).toHaveBeenCalledWith("diff");
    expect(apiFor).toHaveBeenCalledWith(context, "/repo", "o/r", 42, true);
    const read = vi.mocked(charterReview).mock.calls[0]?.[0];
    expect(read).toMatchObject({
      api,
      repo: "o/r",
      owner: "owner",
      pr: 42,
      files,
      view,
    });
    await read?.gh(["pr", "view"]);
    expect(gh).toHaveBeenCalledWith(
      context,
      "/repo",
      "o/r",
      ["pr", "view"],
      42,
    );
  });

  it("records a failing review and leaves readiness to the item's mode", async () => {
    vi.mocked(charterReview).mockResolvedValue({ result: "fail" });

    expect(await guardCharter(context, target, report)).toEqual({
      ...report,
      charter: { result: "fail" },
    });
  });

  it("reads nothing for a report that stopped at its declaration", async () => {
    expect(await guardCharter(context, target, undeclared)).toBe(undeclared);
    expect(readPr).not.toHaveBeenCalled();
  });

  it("refuses a head that moved since the precheck read it", async () => {
    vi.mocked(readPr).mockResolvedValue({ ...view, headSha: "moved" });

    await expect(guardCharter(context, target, report)).rejects.toThrow(
      JudgeError,
    );
    expect(charterReview).not.toHaveBeenCalled();
  });
});
