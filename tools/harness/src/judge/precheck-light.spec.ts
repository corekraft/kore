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
const PATH = "tools/harness/src/judge/x.ts";
const VERDICT = { light: true, reasons: [] };

const context = {
  json: false,
  options: {},
  deps: fakeDeps({ run: vi.fn<Runner["run"]>() }),
};
const read = {
  fs: context.deps.fs,
  root: "/repo",
  pattern: "no-behaviour-change" as const,
  files: [file(PATH)],
  rawDiff: `diff --git a/${PATH} b/${PATH}\n`,
  idea: undefined,
};

function section(path: string, ...lines: string[]): string {
  return [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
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

describe("flagEdits reads each flag value an overlay adds or removes", () => {
  it("reads an added overlay flag set to false as an added edit", () => {
    expect(
      flagEdits(section(OVERLAY, '+      "light-path": false,')),
    ).toStrictEqual([
      { file: OVERLAY, flag: "light-path", change: "added", value: false },
    ]);
  });

  it("reads an added overlay flag set to true as an edit that refuses light", () => {
    expect(
      flagEdits(section(OVERLAY, '+      "evidence-on-actions": true,')),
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
        section(
          OVERLAY,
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

describe("flagEdits reads catalog entries and names the file of each section", () => {
  it("reads a catalog entry that no overlay sets false as an edit that refuses light", () => {
    expect(
      flagEdits(
        section(CATALOG, '+    { "name": "light-path", "kind": "harness" },'),
      ),
    ).toStrictEqual([
      { file: CATALOG, flag: "light-path", change: "added", value: true },
    ]);
  });

  it("keeps a new flag that the catalog adds and an overlay sets false", () => {
    expect(
      flagEdits(
        section(CATALOG, '+    { "name": "light-path", "kind": "harness" },') +
          section(OVERLAY, '+      "light-path": false,'),
      ),
    ).toStrictEqual([
      { file: OVERLAY, flag: "light-path", change: "added", value: false },
    ]);
  });

  it("reads no edit from a values file or from a catalog file other than the flags", () => {
    expect(
      flagEdits(
        section("infra/kore/values.yaml", "+enabled: true", "+enabled: false") +
          section("infra/catalog/components.yaml", '+  { "name": "grafana" },'),
      ),
    ).toStrictEqual([]);
  });

  it("names the file of each section from its own header", () => {
    const text = [
      section(OVERLAY, '+      "light-path": false,'),
      section(CATALOG, '+    { "name": "other-flag", "kind": "harness" },'),
    ].join("");
    expect(flagEdits(text).map((edit) => edit.file)).toStrictEqual([
      OVERLAY,
      CATALOG,
    ]);
  });

  it("reads no edit from the file headers or from a line that names no flag", () => {
    expect(
      flagEdits(
        section(OVERLAY, '+      "owner": "platform",', "  unchanged: true"),
      ),
    ).toStrictEqual([]);
  });
});

describe("lightVerdict classifies from the flag, the pattern, the paths and the diff", () => {
  it("reads the light-path flag and the diff's flag values, then classifies them", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(selectDiff).mockReturnValue(
      section(OVERLAY, '+      "light-path": false,'),
    );
    vi.mocked(classifyLightPath).mockReturnValue(VERDICT);
    expect(await lightVerdict(read)).toBe(VERDICT);
    expect(localFlagOn).toHaveBeenCalledWith(read.fs, "/repo", "light-path");
    expect(classifyLightPath).toHaveBeenCalledWith({
      flagOn: true,
      pattern: "no-behaviour-change",
      changedPaths: [PATH],
      flagValueEdits: [
        { file: OVERLAY, flag: "light-path", change: "added", value: false },
      ],
      loopChallengeRequested: false,
    });
  });

  it("reads only the overlay and catalog sections of the diff", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    vi.mocked(selectDiff).mockReturnValue("");
    await lightVerdict(read);
    expect(selectDiff).toHaveBeenCalledWith(read.rawDiff, [
      "infra/environments/*/environment.yaml",
      "infra/catalog/flags.yaml",
    ]);
  });

  it("lists the previous path of a renamed file beside its new one", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    vi.mocked(selectDiff).mockReturnValue("");
    await lightVerdict({
      ...read,
      files: [file("docs/new.md", "docs/old.md")],
    });
    expect(classifyLightPath).toHaveBeenLastCalledWith(
      expect.objectContaining({ changedPaths: ["docs/new.md", "docs/old.md"] }),
    );
  });

  it("asks for a loop challenge only while loop-self-change is on and an idea is named", async () => {
    vi.mocked(selectDiff).mockReturnValue("");
    vi.mocked(localFlagOn).mockImplementation(
      async (_fs, _root, flag) => flag === LOOP_SELF_CHANGE_FLAG,
    );
    await lightVerdict({ ...read, idea: "#10" });
    expect(classifyLightPath).toHaveBeenLastCalledWith(
      expect.objectContaining({ loopChallengeRequested: true }),
    );
    await lightVerdict({ ...read, idea: undefined });
    expect(classifyLightPath).toHaveBeenLastCalledWith(
      expect.objectContaining({ loopChallengeRequested: false }),
    );
    vi.mocked(localFlagOn).mockResolvedValue(false);
    await lightVerdict({ ...read, idea: "#10" });
    expect(classifyLightPath).toHaveBeenLastCalledWith(
      expect.objectContaining({ loopChallengeRequested: false }),
    );
  });
});

describe("lightFields reports light true, or light false with its reasons", () => {
  const declared = { pattern: "feature-flagged" as const, idea: "#10" };

  it("reports light true alone, reading the light-path flag of the root it is given", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(selectDiff).mockReturnValue("");
    vi.mocked(classifyLightPath).mockReturnValue(VERDICT);
    expect(await lightFields(context, "/repo", declared, [], "")).toStrictEqual(
      {
        light: true,
      },
    );
    expect(localFlagOn).toHaveBeenCalledWith(
      context.deps.fs,
      "/repo",
      "light-path",
    );
  });

  it("reports light false with the reasons classified, and nothing else", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    vi.mocked(selectDiff).mockReturnValue("");
    vi.mocked(classifyLightPath).mockReturnValue({
      light: false,
      reasons: ["The `light-path` flag is off."],
    });
    expect(await lightFields(context, "/repo", declared, [], "")).toStrictEqual(
      {
        light: false,
        lightReasons: ["The `light-path` flag is off."],
      },
    );
  });
});
