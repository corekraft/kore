import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError, parseDeclaration, type Pattern } from "../judge/index.js";
import { briefOf, missingPartsOf, profileOf } from "./profile.js";

// The precheck's parser belongs to the judge domain; this unit takes the answer it is given.
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  parseDeclaration: vi.fn(),
}));

type Declaration = ReturnType<typeof parseDeclaration>;
const declared = (pattern: Pattern): Declaration => ({
  ok: true,
  pattern,
  idea: undefined,
  expandStep: undefined,
});
const refused = (reason: string): Declaration => ({ ok: false, reason });

const IMPL = "Safety pattern: feature-flagged\n";

beforeEach(() => {
  vi.mocked(parseDeclaration).mockReturnValue(declared("feature-flagged"));
});

describe("profileOf takes the evidence profile from the shape label, else the safety pattern", () => {
  it("takes the profile from the one shape label the pull request carries, without reading the precheck", () => {
    expect(profileOf(["shape:impl"], IMPL)).toEqual({
      name: "code",
      from: "shape:impl",
      diagram: true,
      proof: "tests",
    });
    expect(parseDeclaration).not.toHaveBeenCalled();
  });

  it("takes the code profile from the safety pattern when no shape label is set", () => {
    vi.mocked(parseDeclaration).mockReturnValue(
      declared("no-behaviour-change"),
    );
    expect(profileOf([], "Safety pattern: no-behaviour-change\n")).toEqual({
      name: "code",
      from: "safety pattern no-behaviour-change",
      diagram: true,
      proof: "tests",
    });
    expect(parseDeclaration).toHaveBeenCalledWith(
      "Safety pattern: no-behaviour-change\n",
    );
  });

  it("ignores labels that are not shape labels, and falls back to the safety pattern", () => {
    expect(profileOf(["edge:hot-file", "needs-triage"], IMPL)).toMatchObject({
      name: "code",
      from: "safety pattern feature-flagged",
    });
  });

  it.each([
    ["shape:contract", "contract", true, "tests"],
    ["shape:dev-tooling", "code", true, "tests"],
    ["shape:decision", "decision", false, "brief"],
    ["shape:live-proof", "live-proof", false, "live-outcome"],
    ["shape:activation", "activation", false, "outcome"],
  ] as const)("maps %s to the %s profile", (label, name, diagram, proof) => {
    expect(profileOf([label], IMPL)).toEqual({
      name,
      from: label,
      diagram,
      proof,
    });
  });
});

describe("profileOf refuses a pull request it cannot choose a profile for", () => {
  it("refuses a pull request that carries two shape labels, naming both", () => {
    expect(() => profileOf(["shape:impl", "shape:decision"], IMPL)).toThrow(
      JudgeError,
    );
    expect(() => profileOf(["shape:impl", "shape:decision"], IMPL)).toThrow(
      /shape:impl, shape:decision/,
    );
  });

  it("refuses a body whose safety pattern cannot be read, with the reason the precheck gives", () => {
    vi.mocked(parseDeclaration).mockReturnValue(
      refused('Unknown safety pattern "sometimes".'),
    );
    expect(() => profileOf([], "Safety pattern: sometimes\n")).toThrow(
      JudgeError,
    );
    expect(() => profileOf([], "Safety pattern: sometimes\n")).toThrow(
      /Unknown safety pattern "sometimes"/,
    );
  });
});

describe("missingPartsOf refuses a part the profile requires that the writer did not supply", () => {
  const code = {
    name: "code",
    from: "shape:impl",
    diagram: true,
    proof: "tests",
  } as const;

  it("names --diagram when a code profile has no diagram", () => {
    const reasons = missingPartsOf(code, {
      diagram: false,
      tests: ["npx vitest run src/evidence"],
      body: IMPL,
    });
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(/Diagram part/);
    expect(reasons[0]).toMatch(/--diagram <file>/);
  });

  it("names --test when a code profile has no named test", () => {
    const reasons = missingPartsOf(code, {
      diagram: true,
      tests: [],
      body: IMPL,
    });
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(/Proof part/);
    expect(reasons[0]).toMatch(/--test '<command>'/);
  });

  it("names both missing parts when a code profile has neither", () => {
    expect(
      missingPartsOf(code, { diagram: false, tests: [], body: IMPL }),
    ).toHaveLength(2);
  });
});

describe("missingPartsOf refuses a decision with no brief, and requires nothing a profile does not need", () => {
  const code = {
    name: "code",
    from: "shape:impl",
    diagram: true,
    proof: "tests",
  } as const;

  it("refuses a decision that names no brief, and says how to name one", () => {
    const decision = {
      name: "decision",
      from: "shape:decision",
      diagram: false,
      proof: "brief",
    } as const;
    const reasons = missingPartsOf(decision, {
      diagram: false,
      tests: [],
      body: IMPL,
    });
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(/--issue <brief>/);
    expect(reasons[0]).toMatch(/Refs #<brief>/);
  });

  it("requires nothing of a decision whose body names its brief", () => {
    const decision = {
      name: "decision",
      from: "shape:decision",
      diagram: false,
      proof: "brief",
    } as const;
    expect(
      missingPartsOf(decision, {
        diagram: false,
        tests: [],
        body: `Refs #2300\n${IMPL}`,
      }),
    ).toEqual([]);
  });

  it("requires nothing of a live-proof here, since its recorded kore-vps outcome is read by the writer", () => {
    const live = {
      name: "live-proof",
      from: "shape:live-proof",
      diagram: false,
      proof: "live-outcome",
    } as const;
    expect(
      missingPartsOf(live, { diagram: false, tests: [], body: IMPL }),
    ).toEqual([]);
  });

  it("requires nothing of a code profile that has both a diagram and a named test", () => {
    expect(
      missingPartsOf(code, {
        diagram: true,
        tests: ["npx vitest run src/evidence -t refuses"],
        body: IMPL,
      }),
    ).toEqual([]);
  });
});

const DOCS = { docsOnly: true, structural: false } as const;
const STRUCTURAL = { docsOnly: true, structural: true } as const;
const KB = "node skills/bin/harness.mjs hook kb-check --strict";

describe("profileOf picks the docs-only profile when every changed path is documentation", () => {
  it("takes the docs profile, with a stated diagram skip and no proof, when no shape label is set", () => {
    vi.mocked(parseDeclaration).mockReturnValue(
      declared("no-behaviour-change"),
    );
    expect(
      profileOf([], "Safety pattern: no-behaviour-change\n", DOCS),
    ).toEqual({
      name: "docs",
      from: "docs-only paths",
      diagram: false,
      proof: "none",
    });
  });

  it("requires a diagram for a docs-only change to a plan's or ADR's structure or a flow", () => {
    expect(profileOf([], IMPL, STRUCTURAL)).toEqual({
      name: "docs",
      from: "docs-only paths with a structure or flow change",
      diagram: true,
      proof: "none",
    });
  });

  it("keeps the shape label's profile over a docs-only change", () => {
    expect(profileOf(["shape:impl"], IMPL, DOCS)).toMatchObject({
      name: "code",
      from: "shape:impl",
    });
  });

  it("takes the safety pattern's code profile when the change is not docs-only", () => {
    vi.mocked(parseDeclaration).mockReturnValue(
      declared("no-behaviour-change"),
    );
    expect(
      profileOf([], IMPL, { docsOnly: false, structural: false }),
    ).toMatchObject({
      name: "code",
      from: "safety pattern no-behaviour-change",
    });
  });

  it("still refuses a body whose safety pattern cannot be read, even when docs-only", () => {
    vi.mocked(parseDeclaration).mockReturnValue(
      refused('Unknown safety pattern "sometimes".'),
    );
    expect(() => profileOf([], "Safety pattern: sometimes\n", DOCS)).toThrow(
      JudgeError,
    );
  });
});

describe("missingPartsOf requires a kb-check Run of a docs profile, and a diagram only for a structure or flow change", () => {
  const docs = {
    name: "docs",
    from: "docs-only paths",
    diagram: false,
    proof: "none",
  } as const;
  const structural = {
    name: "docs",
    from: "docs-only paths with a structure or flow change",
    diagram: true,
    proof: "none",
  } as const;

  it("refuses a docs profile whose --run names no kb-check, and says which flag supplies it", () => {
    const reasons = missingPartsOf(docs, {
      diagram: false,
      tests: [],
      commands: ["npm test"],
      body: IMPL,
    });
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(/kb-check Run/);
    expect(reasons[0]).toMatch(/--run '<kb-check command>'/);
  });

  it("requires nothing of a docs profile whose --run names kb-check, and no diagram or test", () => {
    expect(
      missingPartsOf(docs, {
        diagram: false,
        tests: [],
        commands: [KB],
        body: IMPL,
      }),
    ).toEqual([]);
  });

  it("refuses a structure or flow change that gives no diagram", () => {
    const reasons = missingPartsOf(structural, {
      diagram: false,
      tests: [],
      commands: [KB],
      body: IMPL,
    });
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toMatch(/Diagram part/);
  });
});

describe("briefOf reads the issue a body refers to as its brief", () => {
  it("reads the number of the first Refs line", () => {
    expect(briefOf("Summary\n\nRefs #2300\nRefs #5\n")).toBe(2300);
  });

  it("is undefined when the body names no issue", () => {
    expect(
      briefOf("Summary\n\nSafety pattern: no-behaviour-change\n"),
    ).toBeUndefined();
  });
});
