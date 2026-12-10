import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderPrBody, type PrBody } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { failed, repoOf } from "./judge-shared.js";
import { prOpenRun } from "./pr-commands.js";
import { gatedBody } from "./pr-open-prepare.js";
import { fixture, REQUIRED, refusedWith } from "./pr-open-support.js";

vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class JudgeError extends Error {},
  NONE: "none",
  patternCheckOf: vi.fn(() => Promise.resolve({ status: "unchecked" })),
  renderPrBody: vi.fn<(input: unknown) => PrBody>(),
}));
vi.mock("./judge-shared.js", () => ({
  failed: vi.fn<(context: CommandContext, error: unknown) => number>(),
  repoOf: vi.fn<(context: CommandContext) => Promise<string>>(),
}));
vi.mock("./pr-link.js", () => ({
  linkPullRequest: vi.fn<(deps: unknown, url: string) => Promise<undefined>>(),
}));

vi.mock("./pr-open-review.js", () => ({
  startReviewAtOpen: vi.fn<() => Promise<undefined>>(),
}));

vi.mock("./pr-open-evidence.js", () => ({
  evidenceAfterOpen: vi.fn<() => Promise<string[]>>(() => Promise.resolve([])),
}));

const FROM_FILE = {
  title: "feat: add pr open",
  pattern: "no-behaviour-change",
  "body-file": "body.md",
};

const posted = (body: string) => [
  "pr",
  "create",
  "--repo",
  "corekraft/kore",
  "--title",
  "feat: add pr open",
  "--body",
  body,
];

const identity = () =>
  vi
    .mocked(renderPrBody)
    .mockImplementation((input) => ({ body: input.body, warnings: [] }));

vi.mock("./pr-open-prepare.js", () => ({
  gatedBody: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(gatedBody).mockReset();
  vi.mocked(gatedBody).mockImplementation((_context, input) =>
    Promise.resolve({ body: `SIGNED\n${input.body}`, repo: "corekraft/kore" }),
  );
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(renderPrBody).mockReset();
  vi.mocked(failed).mockReset();
  vi.mocked(failed).mockReturnValue(1);
});

describe("harness pr open takes a multi-line body from --body-file", () => {
  it("posts the file's text signed, as --body posts the same text", async () => {
    const f = fixture(FROM_FILE);
    f.readFile.mockResolvedValue("Summary.\n");
    identity();
    expect(await prOpenRun(f.context)).toBe(0);
    expect(f.run).toHaveBeenCalledWith("gh", posted("SIGNED\nSummary.\n"), {
      cwd: "/repo",
    });
  });

  it("previews under --dry-run the same body that --body gives for the same text", async () => {
    identity();
    const fromFile = fixture({ ...FROM_FILE, "dry-run": true });
    const fromFlag = fixture({
      ...REQUIRED,
      body: "Summary.\n",
      "dry-run": true,
    });
    await prOpenRun(fromFile.context);
    await prOpenRun(fromFlag.context);
    expect(fromFile.stdout).toHaveBeenCalledWith("SIGNED\nSummary.\n");
    expect(fromFile.stdout.mock.calls).toEqual(fromFlag.stdout.mock.calls);
    expect(fromFile.run).not.toHaveBeenCalled();
  });

  it("creates no PR when --body and --body-file are both given", async () => {
    const f = fixture({ ...FROM_FILE, body: "Summary." });
    expect(await prOpenRun(f.context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(
      f.context,
      refusedWith("--body and --body-file together are refused"),
    );
    expect(f.run).not.toHaveBeenCalled();
  });
});
