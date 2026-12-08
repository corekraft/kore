import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor } from "./hints.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const overlay = (env: string, flag: string, value: boolean): ChangedFile =>
  file(`infra/environments/${env}/environment.yaml`, [
    [ctx('  "features": {'), add(`    "${flag}": ${value},`), ctx("  }")],
  ]);

const source = (path: string, line: string): ChangedFile =>
  file(path, [[add(line)]]);

const none = (
  files: ChangedFile[],
  overlays: {
    environment: string;
    features: Record<string, unknown> | null;
  }[] = [],
) => hintsFor("none", files, overlays, []);

describe("hintsFor none: a flag the diff turns on outside local", () => {
  it("names a flag added on in an environment other than local", () => {
    expect(
      none([overlay("vps", "event-push", true)]).flagsOutsideLocal,
    ).toEqual(["event-push in vps"]);
  });

  it("leaves out a flag turned on only in local", () => {
    expect(
      none([overlay("local", "event-push", true)]).flagsOutsideLocal,
    ).toEqual([]);
  });

  it("leaves out a flag turned off outside local", () => {
    expect(
      none([overlay("vps", "event-push", false)]).flagsOutsideLocal,
    ).toEqual([]);
  });

  it("names a flag the diff's source reads that is on in an overlay other than local", () => {
    expect(
      none(
        [source("tools/kore/src/gate.ts", 'if (features["loop-gate"]) {')],
        [
          { environment: "local", features: { "loop-gate": false } },
          { environment: "vps", features: { "loop-gate": true } },
        ],
      ).flagsOutsideLocal,
    ).toEqual(["loop-gate in vps"]);
  });

  it("leaves out a flag the source reads that is off outside local", () => {
    expect(
      none(
        [source("tools/kore/src/gate.ts", 'if (features["loop-gate"]) {')],
        [{ environment: "vps", features: { "loop-gate": false } }],
      ).flagsOutsideLocal,
    ).toEqual([]);
  });
});

describe("hintsFor none: the charter, cluster, test and outside-effect paths", () => {
  it("lists each charter file the diff touches, and no other ADR", () => {
    expect(
      none([
        file("docs/decisions/0215-the-charter.md"),
        file("docs/decisions/0222-the-owner-keeps-only-money.md"),
        file("docs/decisions/0224-a-none-value.md"),
      ]).charterPaths,
    ).toEqual([
      "docs/decisions/0215-the-charter.md",
      "docs/decisions/0222-the-owner-keeps-only-money.md",
    ]);
  });

  it("reports a cluster-facing change, and not a docs or test change", () => {
    expect(none([file("infra/catalog/flags.yaml")]).clusterFacing).toBe(true);
    expect(
      none([file("docs/index.md"), file("tools/harness/src/judge/x.spec.ts")])
        .clusterFacing,
    ).toBe(false);
  });

  it("reports a test change when the diff touches a spec or test file", () => {
    expect(
      none([file("tools/harness/src/judge/declaration.spec.ts")]).testChanged,
    ).toBe(true);
    expect(
      none([file("tools/harness/src/judge/declaration.ts")]).testChanged,
    ).toBe(false);
  });

  it("lists each path that acts outside the repository, and no other", () => {
    expect(
      none([
        file(".github/workflows/ci.yml"),
        file(".claude/guardrails.yaml"),
        file("tools/harness/src/judge/declaration.ts"),
      ]).externalPaths,
    ).toEqual([".github/workflows/ci.yml", ".claude/guardrails.yaml"]);
  });

  it("reports a plain in-repository fix with nothing to flag", () => {
    expect(
      none([
        file("tools/harness/src/judge/declaration.ts"),
        file("tools/harness/src/judge/declaration.spec.ts"),
      ]),
    ).toEqual({
      flagsOutsideLocal: [],
      charterPaths: [],
      clusterFacing: false,
      testChanged: true,
      externalPaths: [],
      addedSourceFiles: [],
      uncheckedFiles: [],
      unreadableOverlays: [],
    });
  });
});

const withStatus = (
  changed: ChangedFile,
  status: ChangedFile["status"],
): ChangedFile => ({ ...changed, status });

describe("hintsFor none: a file the diff adds, copies or renames that is neither a test nor markdown", () => {
  it("names each added, copied or renamed file that is not a test or markdown, and no other", () => {
    expect(
      none([
        withStatus(file("tools/harness/src/judge/new-gate.ts"), "added"),
        withStatus(file("tools/harness/src/judge/copy.ts"), "copied"),
        withStatus(file("tools/harness/src/judge/new-gate.spec.ts"), "added"),
        withStatus(file("docs/new-note.md"), "added"),
        file("tools/harness/src/judge/old-gate.ts"),
        withStatus(
          file(
            "tools/harness/src/judge/moved.ts",
            [],
            "tools/harness/src/judge/was.ts",
          ),
          "renamed",
        ),
      ]).addedSourceFiles,
    ).toEqual([
      "tools/harness/src/judge/new-gate.ts",
      "tools/harness/src/judge/copy.ts",
      "tools/harness/src/judge/moved.ts",
    ]);
  });
});

describe("hintsFor none: a rename is checked by the path it came from too", () => {
  it("names a rename out of .github/, by its old and new path", () => {
    expect(
      none([file("docs/ci.md", [], ".github/workflows/ci.yml")]).externalPaths,
    ).toEqual([".github/workflows/ci.yml -> docs/ci.md"]);
  });

  it("names a rename out of infra/ as cluster-facing, though its new path is markdown", () => {
    expect(
      none([file("docs/infra-notes.md", [], "infra/catalog/flags.yaml")])
        .clusterFacing,
    ).toBe(true);
  });
});

describe("hintsFor none: an overlay outside local whose features cannot be read", () => {
  it("names each non-local overlay whose features cannot be read, and no other", () => {
    expect(
      none(
        [],
        [
          { environment: "vps", features: null },
          { environment: "local", features: null },
          { environment: "staging", features: { "event-push": true } },
        ],
      ).unreadableOverlays,
    ).toEqual(["vps"]);
  });

  it("names none when every overlay's features can be read", () => {
    expect(
      none([], [{ environment: "vps", features: { "event-push": false } }])
        .unreadableOverlays,
    ).toEqual([]);
  });
});
