import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrBody } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { failed, repoOf } from "./judge-shared.js";
import { prOpenRun } from "./pr-commands.js";
import { renderedDeclaration } from "./pr-open-declaration.js";
import { gatedBody } from "./pr-open-prepare.js";
import { reportOpened } from "./pr-open-report.js";
import { fixture, REQUIRED, refusedWith, URL } from "./pr-open-support.js";

vi.mock("./pr-open-report.js", () => ({
  reportOpened:
    vi.fn<
      (
        context: CommandContext,
        url: string,
        warnings: readonly string[],
        idea: string,
        commands: readonly string[],
      ) => Promise<void>
    >(),
}));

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

vi.mock("./pr-open-prepare.js", () => ({
  gatedBody: vi.fn(),
}));
vi.mock("./pr-open-declaration.js", () => ({
  renderedDeclaration:
    vi.fn<(context: CommandContext, input: unknown) => Promise<PrBody>>(),
}));

beforeEach(() => {
  vi.mocked(gatedBody).mockReset();
  vi.mocked(gatedBody).mockImplementation((_context, input) =>
    Promise.resolve({ body: `SIGNED\n${input.body}`, repo: "corekraft/kore" }),
  );
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(renderedDeclaration).mockReset();
  vi.mocked(renderedDeclaration).mockResolvedValue({
    body: "RENDERED\n",
    warnings: [],
  });
  vi.mocked(failed).mockReset();
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(reportOpened).mockReset();
  vi.mocked(reportOpened).mockResolvedValue(undefined);
});

describe("harness pr open creates the PR through the runner with the rendered body", () => {
  it("passes the rendered body, title and repository to gh pr create", async () => {
    const f = fixture(REQUIRED);
    expect(await prOpenRun(f.context)).toBe(0);
    expect(f.run).toHaveBeenCalledWith(
      "gh",
      [
        "pr",
        "create",
        "--repo",
        "corekraft/kore",
        "--title",
        "feat: add pr open",
        "--body",
        "SIGNED\nRENDERED\n",
      ],
      { cwd: "/repo" },
    );
  });

  it("previews the signed body, keeping the declaration's body", async () => {
    const f = fixture({ ...REQUIRED, "dry-run": true });
    vi.mocked(renderedDeclaration).mockResolvedValue({
      body: "Summary.\n\nRefs #833\nSafety pattern: no-behaviour-change\n",
      warnings: [],
    });
    expect(await prOpenRun(f.context)).toBe(0);
    expect(f.stdout).toHaveBeenCalledWith(
      "SIGNED\nSummary.\n\nRefs #833\nSafety pattern: no-behaviour-change\n",
    );
    expect(f.run).not.toHaveBeenCalled();
  });

  it("hands the declaration its context and the options as numbers and flags", async () => {
    const f = fixture({
      ...REQUIRED,
      issue: "746",
      idea: "abc",
      closes: true,
    });
    await prOpenRun(f.context);
    expect(renderedDeclaration).toHaveBeenCalledWith(f.context, {
      pattern: "no-behaviour-change",
      issue: 746,
      idea: "abc",
      expandStep: undefined,
      reason: undefined,
    });
  });

  it("passes the expand step as a number", async () => {
    const f = fixture({ ...REQUIRED, "expand-step": "700" });
    await prOpenRun(f.context);
    expect(renderedDeclaration).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({ expandStep: 700 }),
    );
  });

  it("adds --base and --head only when asked", async () => {
    const f = fixture({ ...REQUIRED, base: "main", head: "my-branch" });
    await prOpenRun(f.context);
    expect(f.run.mock.calls[0]?.[1]).toEqual(
      expect.arrayContaining(["--base", "main", "--head", "my-branch"]),
    );
  });
});

describe("harness pr open creates nothing it would have to refuse", () => {
  it("creates no PR when the declaration refuses the contract", async () => {
    const f = fixture(REQUIRED);
    const refusal = new Error("names no expand step");
    vi.mocked(renderedDeclaration).mockRejectedValue(refusal);
    expect(await prOpenRun(f.context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(f.context, refusal);
    expect(f.run).not.toHaveBeenCalled();
  });

  it("refuses a missing --title with usage and creates no PR", async () => {
    const f = fixture({ pattern: "no-behaviour-change" });
    await prOpenRun(f.context);
    expect(failed).toHaveBeenCalledWith(f.context, refusedWith("--title"));
    expect(f.run).not.toHaveBeenCalled();
  });

  it("refuses a missing --pattern with usage and creates no PR", async () => {
    const f = fixture({ title: "feat: x" });
    await prOpenRun(f.context);
    expect(failed).toHaveBeenCalledWith(f.context, refusedWith("--pattern"));
    expect(f.run).not.toHaveBeenCalled();
  });

  it("refuses an issue that is not a number and creates no PR", async () => {
    const f = fixture({ ...REQUIRED, issue: "abc" });
    await prOpenRun(f.context);
    expect(failed).toHaveBeenCalledWith(f.context, refusedWith("--issue"));
    expect(f.run).not.toHaveBeenCalled();
  });

  it("reports a gh failure with what to check", async () => {
    const f = fixture(REQUIRED);
    f.run.mockResolvedValue({ code: 1, stdout: "", stderr: "no auth" });
    await prOpenRun(f.context);
    expect(failed).toHaveBeenCalledWith(
      f.context,
      refusedWith("gh auth status"),
    );
  });
});

describe("harness pr open warns and previews", () => {
  it("prints each warning on stderr and still creates the PR", async () => {
    const f = fixture(REQUIRED);
    vi.mocked(renderedDeclaration).mockResolvedValue({
      body: "B\n",
      warnings: ["ADR 0079 warning"],
    });
    expect(await prOpenRun(f.context)).toBe(0);
    expect(f.stderr).toHaveBeenCalledWith("warning: ADR 0079 warning\n");
    expect(f.run).toHaveBeenCalled();
  });

  it("hands the rendered warnings to the report, so they reach the JSON output too", async () => {
    const f = fixture(REQUIRED, true);
    vi.mocked(renderedDeclaration).mockResolvedValue({
      body: "B\n",
      warnings: ["ADR 0079 warning"],
    });
    await prOpenRun(f.context);
    expect(reportOpened).toHaveBeenCalledWith(
      f.context,
      URL,
      ["ADR 0079 warning"],
      "none",
      [],
    );
  });

  it("prints the body and creates nothing under --dry-run", async () => {
    const f = fixture({ ...REQUIRED, "dry-run": true });
    expect(await prOpenRun(f.context)).toBe(0);
    expect(f.stdout).toHaveBeenCalledWith("SIGNED\nRENDERED\n");
    expect(f.run).not.toHaveBeenCalled();
  });
});

describe("harness pr open reports the PR it opened, with its idea, and never blocks on the report", () => {
  it("reports the idea it was given, and hands that idea to the declaration", async () => {
    const f = fixture({ ...REQUIRED, idea: "0030" });
    await prOpenRun(f.context);
    expect(reportOpened).toHaveBeenCalledWith(f.context, URL, [], "0030", []);
    expect(renderedDeclaration).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({ idea: "0030" }),
    );
  });

  it("reports an explicit none and hands the declaration none, the same as a PR with no idea", async () => {
    const withNone = fixture({ ...REQUIRED, idea: "none" });
    await prOpenRun(withNone.context);
    const withNoFlag = fixture(REQUIRED);
    await prOpenRun(withNoFlag.context);
    expect(reportOpened).toHaveBeenNthCalledWith(
      1,
      withNone.context,
      URL,
      [],
      "none",
      [],
    );
    expect(reportOpened).toHaveBeenNthCalledWith(
      2,
      withNoFlag.context,
      URL,
      [],
      "none",
      [],
    );
    expect(renderedDeclaration).toHaveBeenNthCalledWith(
      1,
      withNone.context,
      expect.objectContaining({ idea: "none" }),
    );
    expect(renderedDeclaration).toHaveBeenNthCalledWith(
      2,
      withNoFlag.context,
      expect.objectContaining({ idea: "none" }),
    );
  });

  it("reports nothing when gh refuses to create the PR", async () => {
    const f = fixture(REQUIRED);
    f.run.mockResolvedValue({ code: 1, stdout: "", stderr: "no branch" });
    expect(await prOpenRun(f.context)).toBe(1);
    expect(reportOpened).not.toHaveBeenCalled();
  });

  it("reports nothing under --dry-run, which creates no PR", async () => {
    const f = fixture({ ...REQUIRED, "dry-run": true });
    await prOpenRun(f.context);
    expect(reportOpened).not.toHaveBeenCalled();
  });
});

describe("harness pr open passes the rendered body to the gate, and posts what it returns", () => {
  it("hands the gate the pattern, the idea and the rendered body, and posts what it returns", async () => {
    const f = fixture({ ...REQUIRED, idea: "0030" });
    await prOpenRun(f.context);
    expect(gatedBody).toHaveBeenCalledWith(f.context, {
      pattern: "no-behaviour-change",
      idea: "0030",
      body: "RENDERED\n",
    });
    expect(f.run.mock.calls[0]?.[1]).toContain("SIGNED\nRENDERED\n");
  });

  it("hands the gate none as the idea for a PR that names none", async () => {
    const f = fixture({ ...REQUIRED, idea: "none" });
    await prOpenRun(f.context);
    expect(gatedBody).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({ idea: "none" }),
    );
  });

  it("creates no PR when the gate refuses the body", async () => {
    const f = fixture(REQUIRED);
    const refusal = new Error("refused");
    vi.mocked(gatedBody).mockRejectedValue(refusal);
    expect(await prOpenRun(f.context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(f.context, refusal);
    expect(f.run).not.toHaveBeenCalled();
  });
});

describe("harness pr open reads --expand-step as a PR number, or none for the expand step itself", () => {
  it("passes --expand-step none to the declaration as none, not as a number", async () => {
    const f = fixture({
      ...REQUIRED,
      pattern: "expand-contract",
      "expand-step": "none",
    });
    await prOpenRun(f.context);
    expect(renderedDeclaration).toHaveBeenCalledWith(
      f.context,
      expect.objectContaining({ expandStep: "none" }),
    );
  });

  it("refuses a value for --expand-step that is neither a PR number nor none, before gh is reached", async () => {
    const f = fixture({ ...REQUIRED, "expand-step": "latest" });
    await expect(prOpenRun(f.context)).resolves.toBe(1);
    expect(renderedDeclaration).not.toHaveBeenCalled();
    expect(f.run).not.toHaveBeenCalled();
  });
});
