import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { selectDiff } from "./diff-select.js";
import type { ChangedFile } from "./diff.js";
import { classifyLightPath } from "./light-path.js";
import { flagEdits, lightFields, lightVerdict } from "./precheck-light.js";
import { fakeDeps } from "./precheck-support.js";
import { localFlagOn, LOOP_SELF_CHANGE_FLAG } from "./self-change-flag.js";

vi.mock("./diff-select.js");
vi.mock("./light-path.js", () => ({
  LIGHT_PATH_FLAG: "light-path",
  classifyLightPath: vi.fn(),
}));
vi.mock("./self-change-flag.js");

const OVERLAY = "infra/environments/local/environment.yaml";
const CATALOG = "infra/catalog/flags.yaml";

function overlaySection(...lines: string[]): string {
  return [
    `diff --git a/${OVERLAY} b/${OVERLAY}`,
    `--- a/${OVERLAY}`,
    `+++ b/${OVERLAY}`,
    "@@ -60,6 +60,7 @@",
    ...lines,
    "",
  ].join("\n");
}

function file(path: string, previousPath = path): ChangedFile {
  return {
    path,
    previousPath,
    status: "modified",
    deleted: false,
    added: [],
    addedLines: [],
    removed: 0,
    netRemoved: 0,
    after: [],
    trail: [],
  };
}

const fs = fakeDeps({ run: vi.fn<Runner["run"]>() }).fs;
const READ = {
  fs,
  root: "/repo",
  pattern: "no-behaviour-change" as const,
  files: [file("tools/harness/src/judge/x.ts")],
  rawDiff:
    "diff --git a/tools/harness/src/judge/x.ts b/tools/harness/src/judge/x.ts\n",
  idea: undefined,
};
const VERDICT = { light: true, reasons: [] };

describe("flagEdits reads each flag value an overlay or the catalog adds or removes", () => {
  it("reads an added overlay flag set to false as an added edit that keeps light", () => {
    expect(
      flagEdits(overlaySection('+      "light-path": false,')),
    ).toStrictEqual([
      {
        file: OVERLAY,
        flag: "light-path",
        change: "added",
        value: false,
      },
    ]);
  });

  it("reads an added overlay flag set to true as an edit that refuses light", () => {
    expect(
      flagEdits(overlaySection('+      "evidence-on-actions": true,')),
    ).toStrictEqual([
      {
        file: OVERLAY,
        flag: "evidence-on-actions",
        change: "added",
        value: true,
      },
    ]);
  });

  it("reads a removed overlay flag line as a removed edit, so a changed value refuses light", () => {
    expect(
      flagEdits(
        overlaySection(
          '-      "light-path": true,',
          '+      "light-path": false,',
        ),
      ),
    ).toStrictEqual([
      { file: OVERLAY, flag: "light-path", change: "removed", value: true },
      { file: OVERLAY, flag: "light-path", change: "added", value: false },
    ]);
  });
});

describe("flagEdits reads catalog entries and leaves out what names no flag", () => {
  it("reads a catalog entry as on, since a catalog entry carries no value", () => {
    const text = [
      `diff --git a/${CATALOG} b/${CATALOG}`,
      `--- a/${CATALOG}`,
      `+++ b/${CATALOG}`,
      '+    { "name": "light-path", "kind": "harness", "applies": ["local"] },',
      "",
    ].join("\n");
    expect(flagEdits(text)).toStrictEqual([
      { file: CATALOG, flag: "light-path", change: "added", value: true },
    ]);
  });

  it("names the file of each section from its own header", () => {
    const text = [
      overlaySection('+      "light-path": false,'),
      `diff --git a/${CATALOG} b/${CATALOG}`,
      `+++ b/${CATALOG}`,
      '+    { "name": "other-flag", "kind": "harness" },',
      "",
    ].join("\n");
    expect(flagEdits(text).map((edit) => edit.file)).toStrictEqual([
      OVERLAY,
      CATALOG,
    ]);
  });

  it("reads no edit from the file headers or from a line that names no flag", () => {
    expect(
      flagEdits(
        overlaySection('+      "owner": "platform",', "  unchanged: true"),
      ),
    ).toStrictEqual([]);
  });
});

describe("lightVerdict classifies the pull request from its flag, pattern, paths and diff", () => {
  it("reads the light-path flag, the pattern and the paths, and classifies them", () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(selectDiff).mockReturnValue(
      overlaySection('+      "light-path": false,'),
    );
    vi.mocked(classifyLightPath).mockReturnValue(VERDICT);
    return lightVerdict({
      ...READ,
      files: [file("tools/harness/src/judge/x.ts")],
    }).then((verdict) => {
      expect(verdict).toBe(VERDICT);
      expect(localFlagOn).toHaveBeenCalledWith(fs, "/repo", "light-path");
      expect(classifyLightPath).toHaveBeenCalledWith({
        flagOn: true,
        pattern: "no-behaviour-change",
        changedPaths: ["tools/harness/src/judge/x.ts"],
        flagValueEdits: [
          { file: OVERLAY, flag: "light-path", change: "added", value: false },
        ],
        loopChallengeRequested: false,
      });
    });
  });

  it("reads only the overlay and catalog sections of the diff", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    vi.mocked(selectDiff).mockReturnValue("");
    await lightVerdict(READ);
    expect(selectDiff).toHaveBeenCalledWith(READ.rawDiff, [
      "infra/environments/**",
      "infra/catalog/**",
    ]);
  });

  it("lists the previous path of a renamed file beside its new one", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    vi.mocked(selectDiff).mockReturnValue("");
    await lightVerdict({
      ...READ,
      files: [file("docs/new.md", "docs/old.md")],
    });
    expect(classifyLightPath).toHaveBeenLastCalledWith(
      expect.objectContaining({
        changedPaths: ["docs/new.md", "docs/old.md"],
      }),
    );
  });

  it("asks for a loop challenge only while loop-self-change is on and the pull request names an idea", async () => {
    vi.mocked(selectDiff).mockReturnValue("");
    vi.mocked(localFlagOn).mockImplementation(
      async (_fs, _root, flag) => flag === LOOP_SELF_CHANGE_FLAG,
    );
    await lightVerdict({ ...READ, idea: "#10" });
    expect(classifyLightPath).toHaveBeenLastCalledWith(
      expect.objectContaining({ loopChallengeRequested: true }),
    );
    await lightVerdict({ ...READ, idea: undefined });
    expect(classifyLightPath).toHaveBeenLastCalledWith(
      expect.objectContaining({ loopChallengeRequested: false }),
    );
  });

  it("asks for no loop challenge while loop-self-change is off, even with an idea", async () => {
    vi.mocked(selectDiff).mockReturnValue("");
    vi.mocked(localFlagOn).mockResolvedValue(false);
    await lightVerdict({ ...READ, idea: "#10" });
    expect(classifyLightPath).toHaveBeenLastCalledWith(
      expect.objectContaining({ loopChallengeRequested: false }),
    );
  });
});

describe("lightFields reports light true, or light false with its reasons", () => {
  const context = {
    json: false,
    options: {},
    deps: fakeDeps({ run: vi.fn<Runner["run"]>() }),
  };
  const DECLARED = { pattern: "feature-flagged" as const, idea: "#10" };

  it("reports light true alone when the light path holds", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(selectDiff).mockReturnValue("");
    vi.mocked(classifyLightPath).mockReturnValue({ light: true, reasons: [] });
    expect(await lightFields(context, "/repo", DECLARED, [], "")).toStrictEqual(
      { light: true },
    );
  });

  it("reports light false with the reasons classified, and nothing else", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    vi.mocked(selectDiff).mockReturnValue("");
    vi.mocked(classifyLightPath).mockReturnValue({
      light: false,
      reasons: ["The `light-path` flag is off."],
    });
    expect(await lightFields(context, "/repo", DECLARED, [], "")).toStrictEqual(
      {
        light: false,
        lightReasons: ["The `light-path` flag is off."],
      },
    );
  });

  it("reads the light-path flag from the local overlay of the root it is given", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    vi.mocked(selectDiff).mockReturnValue("");
    vi.mocked(classifyLightPath).mockReturnValue({ light: false, reasons: [] });
    await lightFields(context, "/repo", DECLARED, [], "");
    expect(localFlagOn).toHaveBeenCalledWith(
      context.deps.fs,
      "/repo",
      "light-path",
    );
  });
});
