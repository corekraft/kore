import { describe, expect, it } from "vitest";
import { commentFailure } from "./feedback-comments.js";

const COMMAND = "mise run lint:comments a.yaml";
const report = (total: number) =>
  `{"mode":"enforce","total":${total},"languages":{},"uncovered":[]}`;

describe("comment failure message", () => {
  it("names the comment when the report counts one, ignoring mise's own lines", () => {
    const output = `[lint:comments] $ node x\n${report(2)}`;
    expect(commentFailure("/r/a.yaml", COMMAND, output, output)).toBe(
      `/r/a.yaml carries a comment. Code and config carry no comments; remove it.\n${output}`,
    );
  });

  it("says the check failed, and how to rerun it, when the output is no report", () => {
    expect(
      commentFailure("/r/a.yaml", COMMAND, "Error: ENOENT", "Error: ENOENT"),
    ).toBe(
      "lint:comments failed on /r/a.yaml without a comment report. Run `mise run lint:comments a.yaml` to see why.\nError: ENOENT",
    );
  });

  it("says the check failed when the report counts no comment", () => {
    expect(commentFailure("/r/a.yaml", COMMAND, report(0), report(0))).toBe(
      `lint:comments failed on /r/a.yaml without a comment report. Run \`mise run lint:comments a.yaml\` to see why.\n${report(0)}`,
    );
  });
});
