import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activationOn,
  auditDeclaration,
  movedDeclaration,
  parseDeclaration,
  patternNoneOn,
  stagedReleaseOn,
} from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import {
  declarationCommands,
  recordDeclaration,
} from "./judge-declaration-command.js";
import { openJudgeLedger } from "./judge-shared.js";
import { prDeclarationBlocksOn } from "./pr-declaration-blocks-flag.js";

vi.mock("../judge/index.js", async (original) => ({
  ...(await original<typeof import("../judge/index.js")>()),
  auditDeclaration: vi.fn(),
  movedDeclaration: vi.fn(),
  parseDeclaration: vi.fn(),
  patternNoneOn: vi.fn(),
  activationOn: vi.fn(),
  stagedReleaseOn: vi.fn(),
}));
vi.mock("../runtime/index.js", async (original) => ({
  ...(await original<typeof import("../runtime/index.js")>()),
  readRepository: vi.fn(() => ({ ok: true, value: undefined })),
  bundleMainRoot: vi.fn(),
}));
vi.mock("./judge-shared.js");
vi.mock("./pr-declaration-blocks-flag.js", () => ({
  prDeclarationBlocksOn: vi.fn(),
}));

function contextOf(body: string) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const context = contextWith({
    stdin: vi.fn().mockResolvedValue(body),
    stdout,
    stderr,
  });
  return { context, stdout, stderr };
}

const DECLARES_NONE = {
  ok: true,
  pattern: "none",
  idea: undefined,
  expandStep: undefined,
} as const;

beforeEach(() => {
  vi.mocked(parseDeclaration).mockReturnValue({ ok: false, reason: "no" });
  vi.mocked(patternNoneOn).mockResolvedValue(false);
  vi.mocked(activationOn).mockResolvedValue(false);
  vi.mocked(stagedReleaseOn).mockResolvedValue(false);
  vi.mocked(prDeclarationBlocksOn).mockResolvedValue(false);
});

describe("harness judge declaration", () => {
  it("audits the PR body read from stdin and exits 0 when it passes", async () => {
    const { context, stdout, stderr } = contextOf("BODY");
    vi.mocked(auditDeclaration).mockReturnValue({ ok: true });
    expect(await declarationCommands.declaration?.run(context)).toBe(0);
    expect(auditDeclaration).toHaveBeenCalledWith("BODY", false, false, false);
    expect(stdout).toHaveBeenCalledWith("PR body declaration: ok\n");
    expect(stderr).not.toHaveBeenCalled();
  });

  it("names the problem on stderr and exits 1 when the audit fails and pr-declaration-blocks is on", async () => {
    const { context, stdout, stderr } = contextOf("BODY");
    vi.mocked(prDeclarationBlocksOn).mockResolvedValue(true);
    vi.mocked(auditDeclaration).mockReturnValue({ ok: false, reason: "why" });
    expect(await declarationCommands.declaration?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith("PR body declaration: why\n");
    expect(stdout).not.toHaveBeenCalled();
  });

  it("still names the problem on stderr but exits 0 when pr-declaration-blocks is off, so the workflow stays green", async () => {
    const { context, stdout, stderr } = contextOf("BODY");
    vi.mocked(prDeclarationBlocksOn).mockResolvedValue(false);
    vi.mocked(auditDeclaration).mockReturnValue({ ok: false, reason: "why" });
    expect(await declarationCommands.declaration?.run(context)).toBe(0);
    expect(stderr).toHaveBeenCalledWith("PR body declaration: why\n");
    expect(stdout).not.toHaveBeenCalled();
  });

  it("exits 0 with ok on stdout when the audit passes, even with the flag on", async () => {
    const { context, stdout, stderr } = contextOf("BODY");
    vi.mocked(prDeclarationBlocksOn).mockResolvedValue(true);
    vi.mocked(auditDeclaration).mockReturnValue({ ok: true });
    expect(await declarationCommands.declaration?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith("PR body declaration: ok\n");
    expect(stderr).not.toHaveBeenCalled();
  });

  it("reads the judge-pattern-none flag for a body that declares none, and passes its value", async () => {
    const { context } = contextOf("BODY");
    vi.mocked(parseDeclaration).mockReturnValue(DECLARES_NONE);
    vi.mocked(patternNoneOn).mockResolvedValue(true);
    vi.mocked(auditDeclaration).mockReturnValue({ ok: true });
    await declarationCommands.declaration?.run(context);
    expect(patternNoneOn).toHaveBeenCalled();
    expect(auditDeclaration).toHaveBeenCalledWith("BODY", true, false, false);
  });

  it("reads no flag for a body that declares another pattern", async () => {
    const { context } = contextOf("BODY");
    vi.mocked(parseDeclaration).mockReturnValue({
      ok: true,
      pattern: "feature-flagged",
      idea: undefined,
      expandStep: undefined,
    });
    vi.mocked(auditDeclaration).mockReturnValue({ ok: true });
    await declarationCommands.declaration?.run(context);
    expect(patternNoneOn).not.toHaveBeenCalled();
  });

  it("is read-only and takes an optional PR operand, read only with --repo", () => {
    expect(declarationCommands.declaration?.operand).toBe("pr");
    expect(declarationCommands.declaration?.help?.effects.kind).toBe(
      "read-only",
    );
  });

  it("lists the No flag refusal in its purpose and in its exit 1 meaning", () => {
    const help = declarationCommands.declaration?.help;
    const refusal =
      "a `No flag:` line under a pattern other than expand-contract or branch-by-abstraction";
    expect(help?.purpose).toContain(refusal);
    const exitOne = help?.exits.find((exit) => exit.code === 1)?.meaning ?? "";
    expect(exitOne).toContain(refusal);
  });
});

describe("harness judge declaration --move", () => {
  const moveContext = () => {
    const { context: reading, stdout, stderr } = contextOf("BODY");
    return { context: { ...reading, options: { move: true } }, stdout, stderr };
  };

  it("prints the body with the Safety pattern line moved to the end, and exits 0, when the line is the only problem", async () => {
    const { context, stdout, stderr } = moveContext();
    vi.mocked(movedDeclaration).mockReturnValue({ ok: true, body: "MOVED\n" });
    expect(await declarationCommands.declaration?.run(context)).toBe(0);
    expect(movedDeclaration).toHaveBeenCalledWith("BODY", false, false, false);
    expect(stdout).toHaveBeenCalledWith("MOVED\n");
    expect(stderr).not.toHaveBeenCalled();
  });

  it("names the other problem on stderr and exits 1 when the line cannot be moved", async () => {
    const { context, stdout, stderr } = moveContext();
    vi.mocked(movedDeclaration).mockReturnValue({ ok: false, reason: "why" });
    expect(await declarationCommands.declaration?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "PR body declaration was not moved: why Fix that problem, then rerun `harness judge declaration --move`.\n",
    );
    expect(stdout).not.toHaveBeenCalled();
  });
});

const clock = { now: () => new Date("2026-12-06T10:00:00.000Z") };
const recordingContext = () =>
  ({ deps: { clock } }) as unknown as Parameters<typeof recordDeclaration>[0];
const ledgerWith = (events: { number: number; label: string }[]) => {
  const record = vi.fn().mockResolvedValue({ ok: true });
  const list = vi.fn().mockResolvedValue({ events });
  vi.mocked(openJudgeLedger).mockResolvedValue({ list, record } as never);
  return { list, record };
};
const REPORT = (friction?: string[]) =>
  ({ pr: 42, friction }) as unknown as Parameters<typeof recordDeclaration>[1];

describe("recordDeclaration writes the declaration friction", () => {
  it("records one declaration.audited event per label the precheck named", async () => {
    const { record } = ledgerWith([]);
    await recordDeclaration(
      recordingContext(),
      REPORT(["none-declared", "pattern-false"]),
    );
    expect(record).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenNthCalledWith(1, {
      source: "github",
      kind: "declaration.audited",
      occurredAt: "2026-12-06T10:00:00.000Z",
      number: 42,
      label: "none-declared",
    });
  });

  it("skips a label this PR already recorded, so a rerun adds nothing", async () => {
    const { record } = ledgerWith([{ number: 42, label: "none-declared" }]);
    await recordDeclaration(recordingContext(), REPORT(["none-declared"]));
    expect(record).not.toHaveBeenCalled();
  });

  it("records nothing when the report names no friction", async () => {
    const { list, record } = ledgerWith([]);
    await recordDeclaration(recordingContext(), REPORT(undefined));
    expect(list).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("refuses with the rerun named when the ledger rejects the event", async () => {
    const { record } = ledgerWith([]);
    record.mockResolvedValue({ ok: false, message: "bad label" });
    await expect(
      recordDeclaration(recordingContext(), REPORT(["none-declared"])),
    ).rejects.toThrow("harness judge precheck 42");
  });
});

describe("harness judge declaration reads the staged-release flag", () => {
  it("reads the judge-staged-release flag from the main checkout, not the session's worktree", async () => {
    const { context } = contextOf("BODY");
    vi.mocked(bundleMainRoot).mockResolvedValue("/main");
    vi.mocked(stagedReleaseOn).mockResolvedValue(true);
    vi.mocked(auditDeclaration).mockReturnValue({ ok: true });
    await declarationCommands.declaration?.run(context);
    expect(stagedReleaseOn).toHaveBeenCalledWith(context.deps.fs, "/main");
    expect(auditDeclaration).toHaveBeenCalledWith("BODY", false, false, true);
  });
});
