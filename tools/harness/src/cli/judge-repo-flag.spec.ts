import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  auditDeclaration,
  diffStat,
  parseDeclaration,
  readPr,
  readPrDiff,
  selectDiff,
} from "../judge/index.js";
import { readRepository } from "../runtime/index.js";
import { diffCommands } from "./judge-diff-command.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";
import { contextOf, prView, ROOT } from "./judge-command-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  auditDeclaration: vi.fn(),
  diffStat: vi.fn(),
  parseDeclaration: vi.fn(),
  readPr: vi.fn(),
  readPrDiff: vi.fn(),
  selectDiff: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  readRepository: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  failed: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));

const UNDERCURRENT = "corekraft/undercurrent";

beforeEach(() => {
  vi.mocked(prNumber).mockImplementation((operand) => Number(operand));
  vi.mocked(failed).mockImplementation((context, error) => {
    context.deps.stderr(`${(error as Error).message}\n`);
    return 1;
  });
  vi.mocked(readRepository).mockImplementation((options) => ({
    ok: true,
    value: typeof options["repo"] === "string" ? options["repo"] : undefined,
  }));
  vi.mocked(parseDeclaration).mockReturnValue({ ok: false, reason: "no" });
  vi.mocked(auditDeclaration).mockReturnValue({ ok: true });
  vi.mocked(readPr).mockResolvedValue(prView({ headSha: "abcdef1234" }));
  vi.mocked(diffStat).mockReturnValue([]);
  vi.mocked(selectDiff).mockReturnValue("DIFF");
});

describe("judge diff --repo", () => {
  it("reads the diff of the named repository", async () => {
    const { context, stdout } = contextOf("5", { repo: UNDERCURRENT });
    vi.mocked(repoOf).mockResolvedValue(UNDERCURRENT);
    vi.mocked(readPrDiff).mockResolvedValue({ text: "DIFF", local: false });

    expect(await diffCommands.diff?.run(context)).toBe(0);
    expect(readPrDiff).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ root: ROOT, repo: UNDERCURRENT, pr: 5 }),
    );
    expect(stdout).toHaveBeenCalledWith("DIFF");
  });

  it("names the named repository in its gh failure hint", async () => {
    const { context } = contextOf("5", { repo: UNDERCURRENT });
    vi.mocked(repoOf).mockResolvedValue(UNDERCURRENT);
    vi.mocked(readPrDiff).mockResolvedValue({ text: "DIFF", local: false });

    await diffCommands.diff?.run(context);
    expect(readPrDiff).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        fix: expect.stringContaining(
          "harness judge diff 5 --repo corekraft/undercurrent",
        ),
      }),
    );
  });

  it("names the named repository in its no-matching-glob hint", async () => {
    const { context, stderr } = contextOf("5", {
      repo: UNDERCURRENT,
      path: "skills/**",
    });
    vi.mocked(repoOf).mockResolvedValue(UNDERCURRENT);
    vi.mocked(readPrDiff).mockResolvedValue({ text: "DIFF", local: false });

    expect(await diffCommands.diff?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "harness judge diff 5 --repo corekraft/undercurrent --stat",
      ),
    );
  });

  it("declares the --repo flag and lists it in its help", () => {
    expect(diffCommands.diff?.options).toHaveProperty("repo", "string");
    expect(diffCommands.diff?.help.flags).toHaveProperty("repo");
  });
});
