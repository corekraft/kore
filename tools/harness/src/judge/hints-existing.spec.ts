import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { prereqSplit } from "./hints-prereq.js";
import { add, ctx, del, file, type Line } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));
vi.mock("./hints-prereq.js", () => ({ prereqSplit: vi.fn() }));

const FLAG = "registry-tailnet-forward";

const base = (
  environment: string,
  features: Record<string, unknown> | null,
): BaseOverlay => ({ environment, features });

const DECLARED_OFF: BaseOverlay[] = [
  base("local", {}),
  base("managed-example", { [FLAG]: false }),
  base("vps", { [FLAG]: false }),
];

const source = (path: string, text: string): ChangedFile =>
  file(path, [[ctx("export {};"), add(text)]]);

const READS_FLAG = source(
  "tools/kore/src/images/registry.ts",
  `if (features.isEnabled("${FLAG}")) {`,
);

const overlayEdit = (environment: string): ChangedFile =>
  file(`infra/environments/${environment}/environment.yaml`, [
    [ctx('  "features": {'), del(`    "${FLAG}": false,`), ctx("  }")],
  ]);

describe("hintsFor feature-flagged matches code that reads a declared flag off in every overlay", () => {
  it("accepts source naming a flag declared off wherever it is declared", () => {
    expect(hintsFor("feature-flagged", [READS_FLAG], DECLARED_OFF)).toEqual({
      flags: [],
      flagPresentAndOff: true,
      existingFlags: [FLAG],
    });
  });

  it("accepts a flag declared off in some overlays and absent from the rest", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [READS_FLAG],
        [base("local", {}), base("vps", { [FLAG]: false })],
      ),
    ).toMatchObject({ flagPresentAndOff: true, existingFlags: [FLAG] });
  });

  it("is a mismatch when the flag the source names is on in any overlay", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [READS_FLAG],
        [base("local", { [FLAG]: true }), base("vps", { [FLAG]: false })],
      ),
    ).toMatchObject({ flagPresentAndOff: false });
  });

  it("is a mismatch when a declared value is not the boolean false", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [READS_FLAG],
        [base("vps", { [FLAG]: "off" })],
      ),
    ).toMatchObject({ flagPresentAndOff: false });
  });

  it("is a mismatch when the source names no flag any overlay declares", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [READS_FLAG],
        [base("vps", { "another-flag": false })],
      ),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });
});

describe("hintsFor feature-flagged refuses a diff whose source names no such flag", () => {
  it("is a mismatch when the name appears only unquoted, inside another identifier", () => {
    const bare = source(
      "tools/kore/src/images/registry.ts",
      "const notes = a + text.a;",
    );
    expect(
      hintsFor("feature-flagged", [bare], [base("vps", { a: false })]),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("is a mismatch when the name is read only from a test or a doc", () => {
    const onlyTests = [
      source("tools/kore/src/images/registry.spec.ts", `"${FLAG}"`),
      source("docs/notes/registry.md", `"${FLAG}"`),
    ];
    expect(hintsFor("feature-flagged", onlyTests, DECLARED_OFF)).toEqual({
      flags: [],
      flagPresentAndOff: false,
    });
  });

  it("is a mismatch when the diff also edits an overlay, even one that reads no flag", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [READS_FLAG, overlayEdit("vps")],
        DECLARED_OFF,
      ),
    ).toMatchObject({ flagPresentAndOff: false });
  });

  it("is a mismatch when a base overlay cannot be read", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [READS_FLAG],
        [base("vps", null), base("managed-example", { [FLAG]: false })],
      ),
    ).toMatchObject({ flagPresentAndOff: false });
  });

  it("is a mismatch when no base overlay is given", () => {
    expect(hintsFor("feature-flagged", [READS_FLAG])).toEqual({
      flags: [],
      flagPresentAndOff: false,
    });
  });

  it("keeps the overlay rule when the diff adds an overlay flag that is on", () => {
    const addsOn = file("infra/environments/local/environment.yaml", [
      [ctx('  "features": {'), add(`    "${FLAG}": true,`), ctx("  }")],
    ]);
    expect(
      hintsFor("feature-flagged", [READS_FLAG, addsOn], DECLARED_OFF),
    ).toMatchObject({ flagPresentAndOff: false });
  });
});

describe("hintsFor feature-flagged reads no flag from test support", () => {
  it("is a mismatch when the name is quoted only in a fixture, a support file, a live helper or a testing directory", () => {
    const onlySupport = [
      source("tools/kore/src/images/registry.fixtures.ts", `"${FLAG}"`),
      source("tools/kore/src/images/registry-fixtures.ts", `"${FLAG}"`),
      source("tools/kore/src/images/registry-support.ts", `"${FLAG}"`),
      source("tools/kore/src/images/registry.live.ts", `"${FLAG}"`),
      source("apps/reference/src/testing/fake-postgres.ts", `"${FLAG}"`),
      source("tools/kore/src/testing/headless-browser.ts", `"${FLAG}"`),
      source("tools/harness/src/testing/index.ts", `"${FLAG}"`),
      source("testing/registry.ts", `"${FLAG}"`),
    ];
    for (const support of onlySupport) {
      expect(hintsFor("feature-flagged", [support], DECLARED_OFF)).toEqual({
        flags: [],
        flagPresentAndOff: false,
      });
    }
  });

  it("still matches when a fixture quotes the name and real source reads it", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [
          source("tools/kore/src/images/registry.fixtures.ts", `"${FLAG}"`),
          READS_FLAG,
        ],
        DECLARED_OFF,
      ),
    ).toMatchObject({ flagPresentAndOff: true, existingFlags: [FLAG] });
  });
});

const OWNER = "service-listener-sets";
const PREREQ = "platform-shared-gateway";
const CATALOG = "infra/catalog/flags.yaml";

const NAMED: Line[] = [
  ctx(`        "name": "${OWNER}",`),
  ctx('        "kind": "feature",'),
  ctx('        "applies": ["local", "vps", "managed-example"],'),
];

const WRAPPED: Line[] = [
  del(`        "requires": ["${PREREQ}", "platform-hostname-ownership"]`),
  add('        "requires":'),
  add("          ["),
  add(`            "${PREREQ}",`),
  add('            "platform-hostname-ownership",'),
  add('            "suborg-tenancy"'),
  add("          ]"),
  ctx("      },"),
];

const catalog = (...lines: Line[]): ChangedFile => file(CATALOG, [lines]);

const OWNER_OFF: BaseOverlay[] = [
  base("local", { [OWNER]: false, [PREREQ]: true, "suborg-tenancy": false }),
  base("vps", { [OWNER]: false, [PREREQ]: false }),
  base("managed-example", { [OWNER]: false }),
];

const splitsTo = (owner: string) =>
  vi.mocked(prereqSplit).mockImplementation((files) => ({
    kept: files.map((f) =>
      f.path === CATALOG ? { ...f, added: [], addedLines: [] } : f,
    ),
    owners: [owner],
  }));

beforeEach(() => {
  vi.mocked(prereqSplit).mockImplementation((files) => ({
    kept: [...files],
    owners: [],
  }));
});

describe("hintsFor feature-flagged ignores a prerequisite in a requires list of a flag off everywhere", () => {
  it("passes a wrapped requires list of an owner that is off, though a prerequisite is on in local", () => {
    splitsTo(OWNER);
    expect(
      hintsFor("feature-flagged", [catalog(...NAMED, ...WRAPPED)], OWNER_OFF),
    ).toEqual({ flags: [], flagPresentAndOff: true, existingFlags: [OWNER] });
  });

  it("passes a requires list written on one line", () => {
    splitsTo(OWNER);
    const oneLine = catalog(
      ...NAMED,
      del(`        "requires": ["${PREREQ}"]`),
      add(`        "requires": ["${PREREQ}", "suborg-tenancy"]`),
      ctx("      },"),
    );
    expect(hintsFor("feature-flagged", [oneLine], OWNER_OFF)).toEqual({
      flags: [],
      flagPresentAndOff: true,
      existingFlags: [OWNER],
    });
  });

  it("fails when the owner is on in one overlay", () => {
    splitsTo(OWNER);
    const ownerOn = [...OWNER_OFF, base("staging", { [OWNER]: true })];
    expect(
      hintsFor("feature-flagged", [catalog(...NAMED, ...WRAPPED)], ownerOn),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });
});

describe("hintsFor feature-flagged keeps every other gate around a requires list", () => {
  it("fails when the diff also changes an overlay file", () => {
    const overlay = file("infra/environments/vps/environment.yaml", [
      [ctx('  "features": {'), del('    "other": false,'), ctx("  }")],
    ]);
    expect(
      hintsFor(
        "feature-flagged",
        [catalog(...NAMED, ...WRAPPED), overlay],
        OWNER_OFF,
      ),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("fails when the applies field changes, even with a requires list", () => {
    const applies = catalog(
      ctx(`        "name": "${OWNER}",`),
      ctx('        "kind": "feature",'),
      del('        "applies": ["local", "vps", "managed-example"],'),
      add('        "applies": ["local", "vps"],'),
      ctx(`        "requires": ["${PREREQ}"]`),
    );
    expect(hintsFor("feature-flagged", [applies], OWNER_OFF)).toEqual({
      flags: [],
      flagPresentAndOff: false,
    });
  });

  it("fails when applies and requires change together", () => {
    const both = catalog(
      ctx(`        "name": "${OWNER}",`),
      del('        "applies": ["local", "vps", "managed-example"],'),
      add('        "applies": ["local", "vps"],'),
      ...WRAPPED,
    );
    expect(hintsFor("feature-flagged", [both], OWNER_OFF)).toEqual({
      flags: [],
      flagPresentAndOff: false,
    });
  });

  it("fails when other code reads the prerequisite on an added line", () => {
    splitsTo(OWNER);
    const reads = source(
      "tools/kore/src/images/registry.ts",
      `if (on("${PREREQ}")) {`,
    );
    expect(
      hintsFor(
        "feature-flagged",
        [catalog(...NAMED, ...WRAPPED), reads],
        OWNER_OFF,
      ),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("fails closed when the hunk does not show the name line", () => {
    expect(
      hintsFor("feature-flagged", [catalog(...WRAPPED)], OWNER_OFF),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });
});
