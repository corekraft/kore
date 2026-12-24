import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { activationOn, stagedReleaseOn } from "../judge/index.js";
import { checklistModes, repoOf } from "./judge-shared.js";
import { openedBody } from "./pr-author-marker.js";
import { checkPattern, refusalOf, reportOf } from "./pr-open-pattern.js";
import { gatedBody } from "./pr-open-prepare.js";
import { flagNamesModeOfContext } from "./pr-open-flag-mode.js";
import { referencesGate } from "./pr-open-references.js";
import { ticketGate } from "./pr-open-ticket-gate.js";

vi.mock("../judge/index.js", () => ({
  JudgeError: class JudgeError extends Error {},
  NONE: "none",
  activationOn: vi.fn<() => Promise<boolean>>(),
  stagedReleaseOn: vi.fn<() => Promise<boolean>>(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn<() => Promise<string | undefined>>(),
}));
vi.mock("./judge-shared.js", () => ({
  checklistModes: vi.fn(),
  repoOf: vi.fn<(context: CommandContext) => Promise<string>>(),
}));

type Modes = Awaited<ReturnType<typeof checklistModes>>;
const modes = (mode: "audit" | "enforce") =>
  ({ "pattern-match": mode }) as unknown as Modes;
vi.mock("./pr-author-marker.js", () => ({
  openedBody: vi.fn(),
}));
vi.mock("./pr-open-pattern.js", () => ({
  checkPattern: vi.fn(),
  refusalOf: vi.fn(),
  reportOf: vi.fn(),
}));
vi.mock("./pr-open-ticket-gate.js", () => ({
  ticketGate: vi.fn(),
}));
vi.mock("./pr-open-references.js", () => ({
  referencesGate: vi.fn(),
}));
vi.mock("./pr-open-flag-mode.js", () => ({
  flagNamesModeOfContext: vi.fn(),
}));

const UNCHECKED = { status: "unchecked" } as const;
const INPUT = { pattern: "feature-flagged", idea: "0030", body: "Summary.\n" };

function contextOf(options: Record<string, string | boolean> = {}) {
  const stderr = vi.fn<(text: string) => void>();
  const context = {
    options,
    deps: { root: () => Promise.resolve("/repo"), stderr },
  } as unknown as CommandContext;
  return { context, stderr };
}

beforeEach(() => {
  vi.mocked(activationOn).mockResolvedValue(false);
  vi.mocked(stagedReleaseOn).mockResolvedValue(false);
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(checklistModes).mockResolvedValue(modes("enforce"));
  vi.mocked(checkPattern).mockReset();
  vi.mocked(checkPattern).mockResolvedValue(UNCHECKED);
  vi.mocked(refusalOf).mockReset();
  vi.mocked(refusalOf).mockReturnValue(undefined);
  vi.mocked(reportOf).mockReset();
  vi.mocked(reportOf).mockReturnValue("pattern check: report\n");
  vi.mocked(openedBody).mockReset();
  vi.mocked(openedBody).mockImplementation((_context, body) =>
    Promise.resolve(`SIGNED\n${body}`),
  );
  vi.mocked(ticketGate).mockReset();
  vi.mocked(ticketGate).mockResolvedValue(undefined);
  vi.mocked(referencesGate).mockReset();
  vi.mocked(referencesGate).mockResolvedValue([]);
  vi.mocked(flagNamesModeOfContext).mockResolvedValue("audit");
});

describe("gatedBody checks the ticket's pattern only when the PR names an issue", () => {
  it("runs the ticket gate with the issue, the declared pattern and the override", async () => {
    const { context } = contextOf();
    await gatedBody(context, {
      ...INPUT,
      issue: 4361,
      patternOverride: "The flag gates the rollout.",
    });
    expect(ticketGate).toHaveBeenCalledWith(context.deps.runner, "/repo", {
      repo: "corekraft/kore",
      issue: 4361,
      pattern: "feature-flagged",
      patternOverride: "The flag gates the rollout.",
      mode: "enforce",
      activation: false,
      stagedRelease: false,
    });
  });

  it("reads the judge-activation flag from the main checkout and hands an on flag to the ticket gate", async () => {
    vi.mocked(activationOn).mockResolvedValue(true);
    const { context } = contextOf();
    await gatedBody(context, { ...INPUT, issue: 4361 });
    expect(activationOn).toHaveBeenCalledWith(context.deps.fs, "/main");
    expect(ticketGate).toHaveBeenCalledWith(
      context.deps.runner,
      "/repo",
      expect.objectContaining({ activation: true }),
    );
  });
});

describe("gatedBody reads the judge-staged-release flag for the ticket gate", () => {
  it("reads the judge-staged-release flag from the main checkout and hands an on flag to the ticket gate", async () => {
    vi.mocked(stagedReleaseOn).mockResolvedValue(true);
    const { context } = contextOf();
    await gatedBody(context, { ...INPUT, issue: 4361 });
    expect(stagedReleaseOn).toHaveBeenCalledWith(context.deps.fs, "/main");
    expect(ticketGate).toHaveBeenCalledWith(
      context.deps.runner,
      "/repo",
      expect.objectContaining({ stagedRelease: true }),
    );
  });

  it("hands the gate the pattern-match row's mode, so the ticket follows the row", async () => {
    vi.mocked(checklistModes).mockResolvedValue(modes("audit"));
    const { context } = contextOf();
    await gatedBody(context, { ...INPUT, issue: 4361 });
    expect(ticketGate).toHaveBeenCalledWith(
      context.deps.runner,
      "/repo",
      expect.objectContaining({ mode: "audit" }),
    );
  });

  it("writes the gate's warning on stderr and still signs the body in audit", async () => {
    vi.mocked(checklistModes).mockResolvedValue(modes("audit"));
    vi.mocked(ticketGate).mockResolvedValue("pattern mismatch: T.");
    const { context, stderr } = contextOf();
    await gatedBody(context, { ...INPUT, issue: 4361 });
    expect(stderr).toHaveBeenCalledWith("warning: pattern mismatch: T.\n");
    expect(openedBody).toHaveBeenCalled();
  });

  it("runs no ticket gate when the PR names no issue", async () => {
    const { context } = contextOf();
    await gatedBody(context, INPUT);
    expect(ticketGate).not.toHaveBeenCalled();
  });

  it("signs nothing when the ticket gate refuses the pattern", async () => {
    vi.mocked(ticketGate).mockRejectedValue(new Error("pattern mismatch: T."));
    const { context } = contextOf();
    await expect(gatedBody(context, { ...INPUT, issue: 4361 })).rejects.toThrow(
      "pattern mismatch: T.",
    );
    expect(openedBody).not.toHaveBeenCalled();
  });
});

describe("gatedBody signs the body and returns the repository it targets", () => {
  it("returns the signed body with the repository", async () => {
    const { context } = contextOf();
    expect(await gatedBody(context, INPUT)).toStrictEqual({
      body: "SIGNED\nSummary.\n",
      repo: "corekraft/kore",
    });
  });

  it("asks the check about the root, the repository and the declared pattern", async () => {
    const { context } = contextOf();
    await gatedBody(context, INPUT);
    expect(checkPattern).toHaveBeenCalledWith(
      context,
      "/repo",
      "corekraft/kore",
      "feature-flagged",
      "Summary.\n",
    );
  });

  it("hands openedBody the idea it was given", async () => {
    const { context } = contextOf();
    await gatedBody(context, INPUT);
    expect(openedBody).toHaveBeenCalledWith(context, "Summary.\n", "0030");
  });

  it("hands openedBody no idea for an explicit none", async () => {
    const { context } = contextOf();
    await gatedBody(context, { ...INPUT, idea: "none" });
    expect(openedBody).toHaveBeenCalledWith(context, "Summary.\n", undefined);
  });
});

describe("gatedBody refuses a failing check before the body is signed", () => {
  it("throws the check's refusal and signs nothing", async () => {
    vi.mocked(refusalOf).mockReturnValue("pattern mismatch: R. Fix it.");
    const { context } = contextOf();
    await expect(gatedBody(context, INPUT)).rejects.toThrow(
      "pattern mismatch: R. Fix it.",
    );
    expect(openedBody).not.toHaveBeenCalled();
  });
});

describe("gatedBody refuses only while the pattern-match row is enforce, and warns in audit", () => {
  it("warns on stderr and still signs the body when the row is in audit", async () => {
    vi.mocked(refusalOf).mockReturnValue("pattern mismatch: R.");
    vi.mocked(checklistModes).mockResolvedValue(modes("audit"));
    const { context, stderr } = contextOf();
    expect(await gatedBody(context, INPUT)).toStrictEqual({
      body: "SIGNED\nSummary.\n",
      repo: "corekraft/kore",
    });
    expect(stderr).toHaveBeenCalledWith("warning: pattern mismatch: R.\n");
  });
});

describe("gatedBody runs the check only on the diff the checkout holds", () => {
  it("does not run the check when --base names a base, and signs the body", async () => {
    const { context } = contextOf({ base: "main" });
    await gatedBody(context, INPUT);
    expect(checkPattern).not.toHaveBeenCalled();
    expect(openedBody).toHaveBeenCalled();
  });

  it("reports under --dry-run that the check was not run when --head names a head", async () => {
    const { context, stderr } = contextOf({
      head: "my-branch",
      "dry-run": true,
    });
    await gatedBody(context, INPUT);
    expect(checkPattern).not.toHaveBeenCalled();
    expect(reportOf).toHaveBeenCalledWith(UNCHECKED, "feature-flagged");
    expect(stderr).toHaveBeenCalledWith("pattern check: report\n");
  });
});

describe("gatedBody reports the check on stderr only under --dry-run", () => {
  it("writes the check's report on stderr under --dry-run", async () => {
    const { context, stderr } = contextOf({ "dry-run": true });
    await gatedBody(context, INPUT);
    expect(reportOf).toHaveBeenCalledWith(UNCHECKED, "feature-flagged");
    expect(stderr).toHaveBeenCalledWith("pattern check: report\n");
  });

  it("writes nothing on stderr for a real run", async () => {
    const { context, stderr } = contextOf();
    await gatedBody(context, INPUT);
    expect(stderr).not.toHaveBeenCalled();
  });
});

describe("gatedBody refuses a body that names a file or flag HEAD does not have, before gh is reached", () => {
  it("writes the gate's warnings on stderr, also under --dry-run, without refusing", async () => {
    vi.mocked(referencesGate).mockResolvedValue([
      "`loop-x`: no environment overlay at HEAD declares it",
    ]);
    const { context, stderr } = contextOf({ "dry-run": true });
    await expect(gatedBody(context, INPUT)).resolves.toBeDefined();
    expect(stderr).toHaveBeenCalledWith(
      "warning: `loop-x`: no environment overlay at HEAD declares it\n",
    );
  });

  it("passes the pr-open-flag-names mode to the gate, read from the inventory", async () => {
    vi.mocked(flagNamesModeOfContext).mockResolvedValue("enforce");
    const { context } = contextOf();
    await gatedBody(context, INPUT);
    expect(referencesGate).toHaveBeenCalledWith(
      context.deps.runner,
      "/repo",
      INPUT.body,
      "enforce",
    );
  });

  it("skips the reference gate when --head names another head, since HEAD is the wrong tree", async () => {
    const { context } = contextOf({ head: "my-branch" });
    await gatedBody(context, INPUT);
    expect(referencesGate).not.toHaveBeenCalled();
  });

  it("runs the reference gate on the body, through the runner and the root", async () => {
    const { context } = contextOf();
    await gatedBody(context, INPUT);
    expect(referencesGate).toHaveBeenCalledWith(
      context.deps.runner,
      "/repo",
      INPUT.body,
      "audit",
    );
  });

  it("refuses with the gate's refusal and signs no body", async () => {
    vi.mocked(referencesGate).mockRejectedValue(
      new Error("docs/gone.md: no such file at HEAD"),
    );
    const { context } = contextOf();
    await expect(gatedBody(context, INPUT)).rejects.toThrow(
      "docs/gone.md: no such file at HEAD",
    );
    expect(openedBody).not.toHaveBeenCalled();
  });

  it("refuses under --dry-run the same way", async () => {
    vi.mocked(referencesGate).mockRejectedValue(
      new Error("`loop-missing`: no environment overlay at HEAD declares it"),
    );
    const { context } = contextOf({ "dry-run": true });
    await expect(gatedBody(context, INPUT)).rejects.toThrow("`loop-missing`");
    expect(openedBody).not.toHaveBeenCalled();
  });
});
