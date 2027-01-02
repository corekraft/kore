import { describe, expect, it } from "vitest";
import {
  addedLines,
  checkBaselineLists,
  describeBaselineFinding,
  isBaselineList,
  type BaselineReader,
  type ChangedFile,
} from "./baseline.js";

interface Files {
  changed: ChangedFile[];
  main: Record<string, string>;
  head: Record<string, string>;
}

function readerOf(files: Files): BaselineReader {
  return {
    changedFiles: () => files.changed,
    readMain: (path) => files.main[path],
    readHead: (path) => files.head[path],
  };
}

const lanesMain = "apps/lanes/detekt-baseline-main.xml";
const lanesList = "<ID>ComplexMethod:Plan.kt:Plan.run</ID>";
const otherFinding = "<ID>LongMethod:Plan.kt:Plan.load</ID>";
const newFinding = "<ID>MagicNumber:Plan.kt:Plan.load</ID>";

function modified(path: string): ChangedFile {
  return { headPath: path, mainPath: path };
}

describe("a list of old findings only shrinks", () => {
  it("fails a head that adds one line to a list of old findings", () => {
    const findings = checkBaselineLists(
      readerOf({
        changed: [modified(lanesMain)],
        main: { [lanesMain]: `${lanesList}\n${otherFinding}\n` },
        head: { [lanesMain]: `${lanesList}\n${otherFinding}\n${newFinding}\n` },
      }),
    );

    expect(findings).toEqual([{ path: lanesMain, addedLines: [newFinding] }]);
  });

  it("reports each list that grew, in path order", () => {
    const knip = "tools/harness/knip-list.json";
    const findings = checkBaselineLists(
      readerOf({
        changed: [modified(lanesMain), modified(knip)],
        main: { [lanesMain]: "a\n", [knip]: "b\n" },
        head: { [lanesMain]: "a\nc\n", [knip]: "b\nd\n" },
      }),
    );

    expect(findings).toEqual([
      { path: lanesMain, addedLines: ["c"] },
      { path: knip, addedLines: ["d"] },
    ]);
  });

  it("fails a list that is renamed and gains a line, compared with its old path", () => {
    const renamed = "apps/lanes/detekt-baseline-renamed.xml";
    const findings = checkBaselineLists(
      readerOf({
        changed: [{ headPath: renamed, mainPath: lanesMain }],
        main: { [lanesMain]: `${lanesList}\n` },
        head: { [renamed]: `${lanesList}\n${newFinding}\n` },
      }),
    );

    expect(findings).toEqual([{ path: renamed, addedLines: [newFinding] }]);
  });

  it("fails a new list in a change that also deletes a list", () => {
    const created = "apps/agent-runtime/detekt-baseline-main.xml";
    const findings = checkBaselineLists(
      readerOf({
        changed: [
          { headPath: created, mainPath: undefined },
          { headPath: undefined, mainPath: lanesMain },
        ],
        main: { [lanesMain]: `${lanesList}\n` },
        head: { [created]: `${lanesList}\n${newFinding}\n` },
      }),
    );

    expect(findings).toEqual([
      { path: created, addedLines: [lanesList, newFinding] },
    ]);
  });
});

describe("a head that shrinks a list or leaves it alone", () => {
  it("passes a head that removes one line from a list", () => {
    const findings = checkBaselineLists(
      readerOf({
        changed: [modified(lanesMain)],
        main: { [lanesMain]: `${lanesList}\n${otherFinding}\n` },
        head: { [lanesMain]: `${lanesList}\n` },
      }),
    );

    expect(findings).toEqual([]);
  });

  it("passes a head that deletes a list", () => {
    const findings = checkBaselineLists(
      readerOf({
        changed: [{ headPath: undefined, mainPath: lanesMain }],
        main: { [lanesMain]: `${lanesList}\n` },
        head: {},
      }),
    );

    expect(findings).toEqual([]);
  });

  it("passes a list that is renamed and loses a line", () => {
    const renamed = "apps/lanes/detekt-baseline-renamed.xml";
    const findings = checkBaselineLists(
      readerOf({
        changed: [{ headPath: renamed, mainPath: lanesMain }],
        main: { [lanesMain]: `${lanesList}\n${otherFinding}\n` },
        head: { [renamed]: `${lanesList}\n` },
      }),
    );

    expect(findings).toEqual([]);
  });

  it("does not compare a list that main does not have yet", () => {
    const findings = checkBaselineLists(
      readerOf({
        changed: [{ headPath: lanesMain, mainPath: undefined }],
        main: {},
        head: { [lanesMain]: `${lanesList}\n${otherFinding}\n` },
      }),
    );

    expect(findings).toEqual([]);
  });

  it("passes a head that only reorders the lines of a list", () => {
    const findings = checkBaselineLists(
      readerOf({
        changed: [modified(lanesMain)],
        main: { [lanesMain]: `${lanesList}\n${otherFinding}\n` },
        head: { [lanesMain]: `${otherFinding}\n${lanesList}\n` },
      }),
    );

    expect(findings).toEqual([]);
  });

  it("ignores a file that is not a list, even when it grows", () => {
    const findings = checkBaselineLists(
      readerOf({
        changed: [modified("docs/index.md")],
        main: { "docs/index.md": "one\n" },
        head: { "docs/index.md": "one\ntwo\n" },
      }),
    );

    expect(findings).toEqual([]);
  });
});

describe("addedLines", () => {
  it("counts a repeated line as added when main holds it once", () => {
    expect(addedLines("x\n", "x\nx\n")).toEqual(["x"]);
  });

  it("ignores blank lines and indentation alone", () => {
    expect(addedLines("  <ID>a</ID>\n", "<ID>a</ID>\n\n")).toEqual([]);
  });
});

describe("isBaselineList", () => {
  it("matches each detekt baseline and each Knip list, at any depth", () => {
    expect(isBaselineList("apps/lanes/detekt-baseline-main.xml")).toBe(true);
    expect(isBaselineList("apps/grants/detekt-baseline.xml")).toBe(true);
    expect(isBaselineList("apps/undercurrent/frontend/knip-list.json")).toBe(
      true,
    );
  });

  it("refuses a settings file and a file whose name only contains a list name", () => {
    expect(isBaselineList("tools/harness/knip.json")).toBe(false);
    expect(isBaselineList("apps/x/not-detekt-baseline.xml")).toBe(false);
    expect(isBaselineList("apps/x/src/detekt-baseline.kt")).toBe(false);
  });
});

describe("describeBaselineFinding", () => {
  it("names the list, each new line and the fix", () => {
    expect(
      describeBaselineFinding({
        path: lanesMain,
        addedLines: [newFinding],
      }),
    ).toBe(
      `\`${lanesMain}\` adds 1 line that main does not have: \`${newFinding}\`. A list of old findings only shrinks. Remove each new line from the list, and fix its finding in the code.`,
    );
  });

  it("counts the new lines of a list that grew by more than one", () => {
    expect(
      describeBaselineFinding({
        path: lanesMain,
        addedLines: ["a", "b"],
      }),
    ).toBe(
      `\`${lanesMain}\` adds 2 lines that main does not have: \`a\`, \`b\`. A list of old findings only shrinks. Remove each new line from the list, and fix its finding in the code.`,
    );
  });
});
