import { beforeEach, describe, expect, it, vi } from "vitest";
import { activationFindings } from "./activation.js";
import { crossProductFindings } from "./cross-product.js";
import { criticalPathFindings } from "./critical-path.js";
import { cycleFindings } from "./cycles.js";
import { decisionFindings, type BriefParser } from "./decision.js";
import type { Finding, RuleName } from "./finding.js";
import { checkGraph } from "./index.js";
import { ownerActionFindings } from "./owner-action.js";
import { graphOf, ticket } from "./rule-fixtures.js";
import { sharedFileFindings } from "./shared-file.js";
import { shapeFindings } from "./shape.js";
import { issue } from "../graph-support.js";

// Each rule is an automock: this spec runs none of them, only the rules index.
vi.mock("./activation.js");
vi.mock("./critical-path.js");
vi.mock("./cross-product.js");
vi.mock("./cycles.js");
vi.mock("./decision.js");
vi.mock("./owner-action.js");
vi.mock("./shape.js");
vi.mock("./shared-file.js");

const found = (rule: RuleName, number: number, message = "m"): Finding => ({
  rule,
  severity: "error",
  issue: number,
  message,
  fix: "fix it",
});

const graph = graphOf([ticket(1)], []);
const issues = [issue({ number: 1 })];
const parse = vi.fn<BriefParser>();

beforeEach(() => {
  vi.mocked(cycleFindings).mockReturnValue([]);
  vi.mocked(criticalPathFindings).mockReturnValue([]);
  vi.mocked(shapeFindings).mockReturnValue([]);
  vi.mocked(activationFindings).mockReturnValue([]);
  vi.mocked(decisionFindings).mockReturnValue([]);
  vi.mocked(ownerActionFindings).mockReturnValue([]);
  vi.mocked(sharedFileFindings).mockReturnValue([]);
  vi.mocked(crossProductFindings).mockReturnValue([]);
});

describe("graph-check rules index", () => {
  it("runs every rule over the graph, and the decision rule over the issues and the parser", () => {
    checkGraph(graph, issues, parse);
    expect(cycleFindings).toHaveBeenCalledWith(graph);
    expect(criticalPathFindings).toHaveBeenCalledWith(graph);
    expect(shapeFindings).toHaveBeenCalledWith(graph);
    expect(activationFindings).toHaveBeenCalledWith(graph);
    expect(decisionFindings).toHaveBeenCalledWith(graph, issues, parse);
    expect(ownerActionFindings).toHaveBeenCalledWith(graph);
    expect(sharedFileFindings).toHaveBeenCalledWith(graph);
    expect(crossProductFindings).toHaveBeenCalledWith(graph);
  });

  it("returns no findings for a graph every rule passes", () => {
    expect(checkGraph(graph, issues, parse)).toEqual([]);
  });

  it("lists the findings sorted by rule, then issue, then message, whatever order a rule returns them", () => {
    vi.mocked(ownerActionFindings).mockReturnValue([found("owner-action", 5)]);
    vi.mocked(crossProductFindings).mockReturnValue([
      found("cross-product", 6),
    ]);
    vi.mocked(sharedFileFindings).mockReturnValue([found("shared-file", 7)]);
    vi.mocked(decisionFindings).mockReturnValue([
      found("decision", 2, "b"),
      found("decision", 2, "a"),
    ]);
    vi.mocked(shapeFindings).mockReturnValue([
      found("shape", 4),
      found("shape", 1),
    ]);
    vi.mocked(cycleFindings).mockReturnValue([found("cycle", 9)]);

    const sorted = checkGraph(graph, issues, parse).map(
      (finding) => `${finding.rule} #${finding.issue} ${finding.message}`,
    );
    expect(sorted).toEqual([
      "cycle #9 m",
      "shape #1 m",
      "shape #4 m",
      "decision #2 a",
      "decision #2 b",
      "owner-action #5 m",
      "shared-file #7 m",
      "cross-product #6 m",
    ]);
  });

  it("keeps the findings of every rule, none dropped", () => {
    vi.mocked(criticalPathFindings).mockReturnValue([
      found("critical-path", 1),
    ]);
    vi.mocked(activationFindings).mockReturnValue([found("activation", 3)]);
    expect(
      checkGraph(graph, issues, parse).map((finding) => finding.rule),
    ).toEqual(["critical-path", "activation"]);
  });
});
