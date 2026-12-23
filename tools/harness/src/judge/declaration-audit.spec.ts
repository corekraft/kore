import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditDeclaration, movedDeclaration } from "./declaration-audit.js";
import {
  gateActivation,
  gateNone,
  gateStagedRelease,
  parseDeclaration,
} from "./declaration.js";

vi.mock("./declaration.js");

beforeEach(() => {
  vi.mocked(gateNone).mockImplementation((declaration) => declaration);
  vi.mocked(gateActivation).mockImplementation((declaration) => declaration);
  vi.mocked(gateStagedRelease).mockImplementation((declaration) => declaration);
});

const VALID = {
  ok: true,
  pattern: "no-behaviour-change",
  idea: undefined,
  expandStep: undefined,
} as const;

describe("auditDeclaration", () => {
  it("passes a body whose one valid pattern line is its last line", () => {
    vi.mocked(parseDeclaration).mockReturnValue(VALID);
    expect(
      auditDeclaration("Refs #1\n\nSafety pattern: no-behaviour-change\n"),
    ).toEqual({ ok: true });
    expect(parseDeclaration).toHaveBeenCalledWith(
      "Refs #1\n\nSafety pattern: no-behaviour-change\n",
    );
  });

  it("reports the parser's reason when the declaration is not valid", () => {
    vi.mocked(parseDeclaration).mockReturnValue({ ok: false, reason: "no" });
    expect(auditDeclaration("Safety pattern: nope")).toEqual({
      ok: false,
      reason: "no",
    });
  });

  it("says the valid declaration is present but not last, names the lines after it, and tells the writer to move it", () => {
    vi.mocked(parseDeclaration).mockReturnValue(VALID);
    expect(
      auditDeclaration("Safety pattern: no-behaviour-change\nIdea: x\n"),
    ).toEqual({
      ok: false,
      reason:
        "The `Safety pattern:` line is present but not the last line of the PR body. Lines follow it: `Idea: x`. Move the line to the end, below them, or print the body with the line moved: `harness judge declaration --move < body.md` for a body on stdin, or `harness judge declaration <pr> --repo <owner/name> --move` for a PR.",
    });
  });

  it("ignores a trailing HTML comment and blank lines when finding the last line", () => {
    vi.mocked(parseDeclaration).mockReturnValue(VALID);
    expect(
      auditDeclaration(
        "Safety pattern: no-behaviour-change\n\n<!-- note -->\n\n",
      ),
    ).toEqual({ ok: true });
  });

  it("reports an empty body, which the parser has already refused", () => {
    vi.mocked(parseDeclaration).mockReturnValue(VALID);
    expect(auditDeclaration("").ok).toBe(false);
  });

  it("passes a body with no Capability line when no capability map is given", () => {
    vi.mocked(parseDeclaration).mockReturnValue(VALID);
    expect(
      auditDeclaration("Refs #1\n\nSafety pattern: no-behaviour-change\n"),
    ).toEqual({ ok: true });
  });
});

describe("auditDeclaration checks the Capability line when a capability map is given", () => {
  const known = new Map<string, Set<string>>([
    ["factory", new Set(["capability-line", "ticket-check"])],
  ]);
  const withMap = (body: string) =>
    auditDeclaration(body, false, false, false, known);
  const SAFETY = "Safety pattern: no-behaviour-change\n";

  beforeEach(() => {
    vi.mocked(parseDeclaration).mockReturnValue(VALID);
  });

  it("passes a body whose Capability line names a slug the map holds", () => {
    expect(withMap(`Capability: factory/capability-line\n\n${SAFETY}`)).toEqual(
      {
        ok: true,
      },
    );
  });

  it("refuses a body with no Capability line, and names the line to add", () => {
    expect(withMap(`Refs #1\n\n${SAFETY}`)).toEqual({
      ok: false,
      reason:
        "No Capability line. Add one line: Capability: <domain>/<slug>. Example: Capability: factory/capability-line.",
    });
  });

  it("refuses a body whose Capability slug the map does not hold, and lists the capabilities of its domain", () => {
    expect(withMap(`Capability: factory/missing\n\n${SAFETY}`)).toEqual({
      ok: false,
      reason:
        "Unknown capability factory/missing. The capabilities of factory are: capability-line, ticket-check. Use one of them, or add the entry to docs/domains/factory/CAPABILITIES.md at state decided.",
    });
  });

  it("does not count a Capability line that sits inside an HTML comment", () => {
    expect(
      withMap(`<!-- Capability: factory/capability-line -->\n\n${SAFETY}`).ok,
    ).toBe(false);
  });

  it("reports a misplaced Safety pattern line before it checks the Capability line", () => {
    expect(
      withMap(`Capability: factory/missing\n${SAFETY}Idea: x\n`),
    ).toMatchObject({
      reason: expect.stringContaining("is present but not the last line"),
    });
  });
});

describe("movedDeclaration moves the one Safety pattern line to the end when that is the only problem", () => {
  it("moves the line below the lines that follow it, so the body passes the audit", () => {
    vi.mocked(parseDeclaration).mockReturnValue(VALID);
    expect(
      movedDeclaration(
        "Summary.\n\nSafety pattern: no-behaviour-change\nIdea: x\n",
      ),
    ).toEqual({
      ok: true,
      body: "Summary.\n\nIdea: x\nSafety pattern: no-behaviour-change\n",
    });
  });

  it("moves the line past a Safety pattern line that sits inside an HTML comment, which the audit ignores", () => {
    vi.mocked(parseDeclaration).mockReturnValue(VALID);
    expect(
      movedDeclaration(
        "Summary.\n<!-- Safety pattern: feature-flagged -->\nSafety pattern: no-behaviour-change\nIdea: x\n",
      ),
    ).toEqual({
      ok: true,
      body: "Summary.\n<!-- Safety pattern: feature-flagged -->\nIdea: x\nSafety pattern: no-behaviour-change\n",
    });
  });

  it("refuses to move a Safety pattern line that shares its line with a comment marker, because the move could hide other lines", () => {
    vi.mocked(parseDeclaration).mockReturnValue(VALID);
    expect(
      movedDeclaration(
        "Summary.\n<!--\nnote\n-->Safety pattern: no-behaviour-change\nIdea: x\n",
      ),
    ).toEqual({
      ok: false,
      reason:
        "The `Safety pattern:` line shares its line with an HTML comment marker, so moving it could hide other lines in a comment. Move the line by hand, to the end of the PR body.",
    });
  });

  it("returns a body that already ends with the line unchanged", () => {
    vi.mocked(parseDeclaration).mockReturnValue(VALID);
    const body = "Summary.\n\nSafety pattern: no-behaviour-change\n";
    expect(movedDeclaration(body)).toEqual({ ok: true, body });
  });

  it("refuses the move when another problem remains, and gives that problem", () => {
    vi.mocked(parseDeclaration).mockReturnValue({ ok: false, reason: "no" });
    expect(
      movedDeclaration("Safety pattern: no-behaviour-change\nIdea: x\n"),
    ).toEqual({ ok: false, reason: "no" });
  });

  it("gives the parser's reason and moves nothing when the line is declared twice", () => {
    const reason =
      "The PR declares 2 safety patterns; declare exactly one. Add exactly one `Safety pattern: <pattern>` line to the PR body.";
    vi.mocked(parseDeclaration).mockReturnValue({ ok: false, reason });
    expect(
      movedDeclaration(
        "Safety pattern: no-behaviour-change\nIdea: x\nSafety pattern: feature-flagged\n",
      ),
    ).toEqual({ ok: false, reason });
  });
});
