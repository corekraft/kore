import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrBody } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { failed, repoOf } from "./judge-shared.js";
import { prOpenRun } from "./pr-commands.js";
import { renderedDeclaration } from "./pr-open-declaration.js";
import { gatedBody } from "./pr-open-prepare.js";
import { fixture, REQUIRED, refusedWith } from "./pr-open-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class JudgeError extends Error {},
  NONE: "none",
  patternCheckOf: vi.fn(() => Promise.resolve({ status: "unchecked" })),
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

vi.mock("./pr-open-next.js", () => ({
  nextAfterOpen: vi.fn(() => Promise.resolve({})),
}));

vi.mock("./pr-open-evidence.js", () => ({
  evidenceAfterOpen: vi.fn<() => Promise<string[]>>(() => Promise.resolve([])),
}));

vi.mock("./pr-open-trailers.js", () => ({
  trailerWarnings: vi.fn(() => Promise.resolve([])),
}));

vi.mock("./pr-open-declaration.js", () => ({
  renderedDeclaration:
    vi.fn<(context: CommandContext, input: unknown) => Promise<PrBody>>(),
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

vi.mock("./pr-open-prepare.js", () => ({
  gatedBody: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(gatedBody).mockReset();
  vi.mocked(gatedBody).mockImplementation((_context, input) =>
    Promise.resolve({ body: `SIGNED\n${input.body}`, repo: "corekraft/kore" }),
  );
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(renderedDeclaration).mockReset();
  vi.mocked(renderedDeclaration).mockResolvedValue({
    body: "Summary.\n",
    warnings: [],
  });
  vi.mocked(failed).mockReset();
  vi.mocked(failed).mockReturnValue(1);
});

describe("harness pr open takes a multi-line body from --body-file, through the declaration", () => {
  it("posts the declaration's body signed", async () => {
    const f = fixture(FROM_FILE);
    expect(await prOpenRun(f.context)).toBe(0);
    expect(f.run).toHaveBeenCalledWith("gh", posted("SIGNED\nSummary.\n"), {
      cwd: "/repo",
    });
  });

  it("hands the declaration the command's context and the declared pattern", async () => {
    const f = fixture(FROM_FILE);
    await prOpenRun(f.context);
    expect(renderedDeclaration).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({ pattern: "no-behaviour-change" }),
    );
  });

  it("previews under --dry-run the declaration's body, and creates nothing", async () => {
    const f = fixture({ ...FROM_FILE, "dry-run": true });
    expect(await prOpenRun(f.context)).toBe(0);
    expect(f.stdout).toHaveBeenCalledWith("SIGNED\nSummary.\n");
    expect(f.run).not.toHaveBeenCalled();
  });

  it("creates no PR when the declaration refuses --body and --body-file together", async () => {
    const f = fixture({ ...FROM_FILE, body: "Summary." });
    vi.mocked(renderedDeclaration).mockRejectedValue(
      new Error("--body and --body-file together are refused."),
    );
    expect(await prOpenRun(f.context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(
      f.context,
      refusedWith("--body and --body-file together are refused"),
    );
    expect(f.run).not.toHaveBeenCalled();
  });
});

describe("harness pr open keeps the required flags a body-file PR needs", () => {
  it("refuses a missing --title and creates no PR, with a file body", async () => {
    const f = fixture({ pattern: REQUIRED.pattern, "body-file": "body.md" });
    await prOpenRun(f.context);
    expect(failed).toHaveBeenCalledWith(f.context, refusedWith("--title"));
    expect(f.run).not.toHaveBeenCalled();
  });
});
