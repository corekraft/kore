import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  auditDeclaration,
  movedDeclaration,
  parseDeclaration,
} from "../judge/index.js";
import { readRepository } from "../runtime/index.js";
import { contextOf, ROOT } from "./judge-command-support.js";
import { declarationCommands } from "./judge-declaration-command.js";
import { failed, openJudgeLedger, prNumber } from "./judge-shared.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  auditDeclaration: vi.fn(),
  movedDeclaration: vi.fn(),
  parseDeclaration: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  readRepository: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  failed: vi.fn(),
  openJudgeLedger: vi.fn(),
  prNumber: vi.fn(),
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
});

describe("judge declaration --repo reads one PR's body", () => {
  it("names the PR and its --repo in the rerun it suggests when --move cannot move the line", async () => {
    const { context, run, stderr } = contextOf(
      "5",
      { repo: UNDERCURRENT, move: true },
      false,
    );
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify({ body: "BODY" }),
      stderr: "",
    });
    vi.mocked(movedDeclaration).mockReturnValue({ ok: false, reason: "why" });

    expect(await declarationCommands.declaration?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      `PR body declaration was not moved: why Fix that problem, then rerun \`harness judge declaration 5 --repo ${UNDERCURRENT} --move\`.\n`,
    );
  });

  it("reads the body of the named repository's PR through gh, not stdin, and audits it", async () => {
    const stdin = vi.fn();
    const { context, run } = contextOf("5", { repo: UNDERCURRENT }, false, {
      stdin,
    });
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify({ body: "BODY" }),
      stderr: "",
    });

    expect(await declarationCommands.declaration?.run(context)).toBe(0);
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "view", "5", "--repo", UNDERCURRENT, "--json", "body"],
      { cwd: ROOT },
    );
    expect(stdin).not.toHaveBeenCalled();
    expect(auditDeclaration).toHaveBeenCalledWith("BODY", false, false, false);
  });

  it("appends nothing to the ledger in app mode", async () => {
    const { context, run } = contextOf("5", { repo: UNDERCURRENT });
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify({ body: "BODY" }),
      stderr: "",
    });

    await declarationCommands.declaration?.run(context);
    expect(openJudgeLedger).not.toHaveBeenCalled();
  });

  it("names the named repository in its gh failure hint", async () => {
    const { context, run, stderr } = contextOf("5", {
      repo: UNDERCURRENT,
    });
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "boom" });

    expect(await declarationCommands.declaration?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "rerun `harness judge declaration 5 --repo corekraft/undercurrent`",
      ),
    );
  });

  it("refuses a PR number without --repo, and reads no body", async () => {
    const stdin = vi.fn();
    const { context, run, stderr } = contextOf("5", {}, false, { stdin });

    expect(await declarationCommands.declaration?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("--repo"));
    expect(stdin).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});

describe("judge declaration --repo answers gh's reply and its help", () => {
  it("reports unreadable output when gh's reply is null, not a crash", async () => {
    const { context, run, stderr } = contextOf("5", { repo: UNDERCURRENT });
    run.mockResolvedValue({ code: 0, stdout: "null", stderr: "" });

    expect(await declarationCommands.declaration?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "gh returned unreadable output for PR #5 in corekraft/undercurrent",
      ),
    );
  });

  it("hands an error that is not a JSON syntax error to the failure handler unchanged", async () => {
    const { context, run, stderr } = contextOf("5", { repo: UNDERCURRENT });
    run.mockResolvedValue({ code: 0, stdout: "{}", stderr: "" });
    const parse = vi.spyOn(JSON, "parse").mockImplementationOnce(() => {
      throw new RangeError("parser exhausted");
    });

    try {
      await declarationCommands.declaration?.run(context);
    } finally {
      parse.mockRestore();
    }
    expect(stderr).toHaveBeenCalledWith("parser exhausted\n");
  });

  it("lists the No flag refusal and every --repo cause in its exit 1 meaning", () => {
    expect(declarationCommands.declaration?.help.exits).toContainEqual({
      code: 1,
      meaning:
        "the declaration is missing, repeated, blank, not a known pattern, not the last line, or has a `No flag:` line under a pattern other than expand-contract or branch-by-abstraction, while the pr-declaration-blocks flag is on; the PR number or --repo is invalid; a PR number has no --repo; gh pr view fails; or gh's output is unreadable. With --move, the Safety pattern line cannot be moved, because another problem remains. stderr names the fix",
    });
  });

  it("declares the --repo flag, its operand, and lists the flag in its help", () => {
    expect(declarationCommands.declaration?.options).toHaveProperty(
      "repo",
      "string",
    );
    expect(declarationCommands.declaration?.operand).toBe("pr");
    expect(declarationCommands.declaration?.help.flags).toHaveProperty("repo");
  });

  it("declares the --move flag as a boolean and lists it in its help", () => {
    expect(declarationCommands.declaration?.options).toHaveProperty(
      "move",
      "boolean",
    );
    expect(declarationCommands.declaration?.help.flags).toHaveProperty("move");
  });
});
