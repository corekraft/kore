import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { prereqSplit } from "./hints-prereq.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));
vi.mock("./hints-prereq.js", () => ({ prereqSplit: vi.fn() }));

const FLAG = "platform-dns";
const OTHER = "registry-tailnet-forward";
const ON = "flag-on";
const SRC = "tools/kore/src/images/registry.ts";

const base = (
  environment: string,
  features: Record<string, unknown> | null,
): BaseOverlay => ({ environment, features });

const DECLARED_OFF: BaseOverlay[] = [
  base("local", {}),
  base("vps", { [FLAG]: false }),
];

const source = (path: string, ...texts: string[]): ChangedFile =>
  file(path, [[ctx("export {};"), ...texts.map((text) => add(text))]]);

const NOT_READ = { flags: [], flagPresentAndOff: false };

const LONE_LINES = [`"`, `'`, "`"].flatMap((quote) =>
  [",", ""].flatMap((comma) =>
    ["  ", "        "].map((indent) => [
      `${indent.length} spaces, quote ${quote}, ${comma === "" ? "no" : "with"} comma`,
      `${indent}service: ${quote}${FLAG}${quote}${comma}`,
    ]),
  ),
);

const KEPT_LINES = [
  ["service with a second property", `  service: "${FLAG}", port: 53,`],
  ["service in braces", `{ service: "${FLAG}" }`],
  ["quoted service key", `"service": "${FLAG}",`],
  ["const named service", `const service = "${FLAG}";`],
  ["service with a cast", `service: "${FLAG}" as const,`],
];

beforeEach(() => {
  vi.mocked(prereqSplit).mockImplementation((files) => ({
    kept: [...files],
    owners: [],
  }));
});

describe("hintsFor feature-flagged does not read a lone service name line as a read of the flag", () => {
  it("is a mismatch when the diff only adds a lone service name line", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [source(SRC, `  service: "${FLAG}",`)],
        DECLARED_OFF,
      ),
    ).toEqual(NOT_READ);
  });

  it.each(LONE_LINES)(
    "is a mismatch for a lone service name line with %s",
    (_label, line) => {
      expect(
        hintsFor("feature-flagged", [source(SRC, line)], DECLARED_OFF),
      ).toEqual(NOT_READ);
    },
  );

  it("still reads the flag when an added line names it in a call", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [source(SRC, `  service: "${FLAG}",`, `if (on("${FLAG}")) {`)],
        DECLARED_OFF,
      ),
    ).toMatchObject({ flagPresentAndOff: true, existingFlags: [FLAG] });
  });

  it("counts only the off read when a lone service line names a flag that is on", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [
          source(
            SRC,
            `  service: "${ON}",`,
            `if (features.isEnabled("${OTHER}")) {`,
          ),
        ],
        [base("local", {}), base("vps", { [ON]: true, [OTHER]: false })],
      ),
    ).toMatchObject({ flagPresentAndOff: true, existingFlags: [OTHER] });
  });
});

describe("hintsFor feature-flagged still reads the flag from other uses of the name", () => {
  it.each(KEPT_LINES)(
    "still reads the flag from a line with %s",
    (_label, line) => {
      expect(
        hintsFor("feature-flagged", [source(SRC, line)], DECLARED_OFF),
      ).toMatchObject({ flagPresentAndOff: true, existingFlags: [FLAG] });
    },
  );

  it("still reads the flag from a constant whose name is on a lone service name line", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [source(SRC, `  service: "${FLAG}",`)],
        DECLARED_OFF,
        [{ name: "service", flag: FLAG }],
      ),
    ).toMatchObject({ flagPresentAndOff: true, existingFlags: [FLAG] });
  });

  it("reads only the other flag when a lone service name line sits beside its read", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [
          source(
            SRC,
            `  service: "${FLAG}",`,
            `if (features.isEnabled("${OTHER}")) {`,
          ),
        ],
        [base("local", {}), base("vps", { [FLAG]: false, [OTHER]: false })],
      ),
    ).toMatchObject({ flagPresentAndOff: true, existingFlags: [OTHER] });
  });
});

describe("hintsFor feature-flagged reads no flag from test files", () => {
  it.each([
    ["a spec file", "tools/kore/src/images/registry.spec.ts"],
    ["a test-support file", "tools/kore/src/images/registry-support.ts"],
  ])("reads no flag from a lone service name line in %s", (_label, path) => {
    expect(
      hintsFor(
        "feature-flagged",
        [source(path, `  service: "${FLAG}",`)],
        DECLARED_OFF,
      ),
    ).toEqual(NOT_READ);
  });
});

describe("hintsFor none keeps the old reading of a lone service name line", () => {
  it("still counts a lone service name line as a flag outside local", () => {
    expect(
      hintsFor(
        "none",
        [source(SRC, `  service: "${FLAG}",`)],
        [base("local", {}), base("vps", { [FLAG]: true })],
      ),
    ).toMatchObject({ flagsOutsideLocal: [`${FLAG} in vps`] });
  });
});
