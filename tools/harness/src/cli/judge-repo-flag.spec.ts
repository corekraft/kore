import { describe, expect, it, vi } from "vitest";
import {
  auditDeclaration,
  hasSentBack,
  readPr,
  sendBackBody,
} from "../judge/index.js";
import { fakeLedger } from "./command-support.js";
import { declarationCommands } from "./judge-declaration-command.js";
import { diffCommands } from "./judge-diff-command.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { appModeOf } from "./judge-target.js";
import { openJudgeLedger } from "./judge-shared.js";
import { contextOf, prView, ROOT } from "./judge-command-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  auditDeclaration: vi.fn(),
  hasSentBack: vi.fn(),
  readPr: vi.fn(),
  sendBackBody: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  openJudgeLedger: vi.fn(),
}));
vi.mock("./judge-target.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-target.js")>()),
  appModeOf: vi.fn(),
}));

const ORIGIN = "corekraft/kore";
const UNDERCURRENT = "corekraft/undercurrent";
const SEND_BACK = { reason: "too slow", category: "failed-check" };

function sendBackOf(options: Record<string, string>, app: boolean) {
  const { context, run, stdout } = contextOf("5", options);
  const ledger = fakeLedger([]);
  vi.mocked(appModeOf).mockResolvedValue(app);
  vi.mocked(openJudgeLedger).mockResolvedValue(ledger.ledger);
  vi.mocked(readPr).mockResolvedValue(prView({ headSha: "abcdef1234" }));
  vi.mocked(hasSentBack).mockReturnValue(false);
  vi.mocked(sendBackBody).mockReturnValue("BODY");
  return { context, run, stdout, write: ledger.write };
}

describe("judge send-back --repo", () => {
  it("posts one comment on the named repository and records no send-back event in app mode", async () => {
    const { context, run, write } = sendBackOf(
      { ...SEND_BACK, repo: UNDERCURRENT },
      true,
    );

    expect(await mergeCommands["send-back"]?.run(context)).toBe(0);
    expect(run.mock.calls).toEqual([
      [
        "gh",
        [
          "pr",
          "comment",
          "5",
          "--repo",
          UNDERCURRENT,
          "--body",
          "sender: judge judge-test (judge send-back)\nBODY",
        ],
        { cwd: ROOT },
      ],
    ]);
    expect(write).not.toHaveBeenCalled();
  });

  it("records one send-back event in platform mode, as before", async () => {
    const { context, write } = sendBackOf(
      { ...SEND_BACK, repo: ORIGIN },
      false,
    );

    expect(await mergeCommands["send-back"]?.run(context)).toBe(0);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({ number: 5, category: "failed-check" }),
    );
  });

  it("declares the --repo flag", () => {
    expect(mergeCommands["send-back"]?.options).toHaveProperty(
      "repo",
      "string",
    );
  });

  it("lists the --repo flag in its help", () => {
    expect(mergeCommands["send-back"]?.help.flags).toHaveProperty("repo");
  });
});

describe("judge diff --repo", () => {
  it("reads the diff of the named repository", async () => {
    const { context, run } = contextOf("5", { repo: UNDERCURRENT });

    expect(await diffCommands.diff?.run(context)).toBe(0);
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "diff", "5", "--repo", UNDERCURRENT],
      { cwd: ROOT },
    );
  });

  it("declares the --repo flag and lists it in its help", () => {
    expect(diffCommands.diff?.options).toHaveProperty("repo", "string");
    expect(diffCommands.diff?.help.flags).toHaveProperty("repo");
  });
});

describe("judge declaration --repo", () => {
  it("reads the body of the named repository's PR, not stdin, and audits it", async () => {
    const stdin = vi.fn();
    const { context } = contextOf("5", { repo: UNDERCURRENT }, false, {
      stdin,
    });
    vi.mocked(readPr).mockResolvedValue(prView({ body: "BODY" }));
    vi.mocked(auditDeclaration).mockReturnValue({ ok: true });

    expect(await declarationCommands.declaration?.run(context)).toBe(0);
    expect(readPr).toHaveBeenCalledWith(context, ROOT, UNDERCURRENT, 5);
    expect(stdin).not.toHaveBeenCalled();
    expect(auditDeclaration).toHaveBeenCalledWith("BODY", false);
  });

  it("appends nothing to the ledger in app mode", async () => {
    const { context } = contextOf("5", { repo: UNDERCURRENT });
    vi.mocked(readPr).mockResolvedValue(prView({ body: "BODY" }));
    vi.mocked(auditDeclaration).mockReturnValue({ ok: true });

    await declarationCommands.declaration?.run(context);
    expect(openJudgeLedger).not.toHaveBeenCalled();
  });

  it("refuses a PR number without --repo, and reads no body", async () => {
    const stdin = vi.fn();
    const { context, stderr } = contextOf("5", {}, false, { stdin });

    expect(await declarationCommands.declaration?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("--repo"));
    expect(stdin).not.toHaveBeenCalled();
    expect(readPr).not.toHaveBeenCalled();
  });

  it("declares the --repo flag and lists it in its help", () => {
    expect(declarationCommands.declaration?.options).toHaveProperty(
      "repo",
      "string",
    );
    expect(declarationCommands.declaration?.help.flags).toHaveProperty("repo");
  });
});
