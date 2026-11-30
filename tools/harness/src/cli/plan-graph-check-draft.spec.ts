import { describe, expect, it } from "vitest";
import { CommandError } from "../runtime/index.js";
import { draftIssues } from "./plan-graph-check-draft.js";

const draft = (nodes: unknown) => JSON.stringify({ nodes });

describe("draftIssues: a draft graph read from its JSON", () => {
  it("reads each node as the issue the graph model takes, its blockedBy list being its edges", () => {
    expect(
      draftIssues(
        draft([
          {
            number: 2,
            state: "open",
            labels: ["shape:impl"],
            body: "## Files\n- `a.ts`",
            blockedBy: [1],
          },
          { number: 1, state: "closed" },
        ]),
      ),
    ).toEqual([
      {
        number: 2,
        state: "open",
        labels: ["shape:impl"],
        body: "## Files\n- `a.ts`",
        blockedBy: [1],
      },
      { number: 1, state: "closed", labels: [], body: "", blockedBy: [] },
    ]);
  });

  it("refuses text that is not JSON, and says how to write the file", () => {
    expect(() => draftIssues("{nodes:")).toThrow(CommandError);
    expect(() => draftIssues("{nodes:")).toThrow(/not JSON.*"nodes"/);
  });

  it("refuses a document with no nodes array, naming the shape it needs", () => {
    expect(() => draftIssues(JSON.stringify({ issues: [] }))).toThrow(
      /needs a top-level "nodes" array/,
    );
    expect(() => draftIssues("[]")).toThrow(/needs a top-level "nodes" array/);
  });

  it("refuses a node without a positive whole number, naming its position", () => {
    expect(() => draftIssues(draft([{ state: "open" }]))).toThrow(
      /node 1 needs a positive whole-number "number"/,
    );
    expect(() => draftIssues(draft([{ number: 0, state: "open" }]))).toThrow(
      /node 1 needs a positive whole-number "number"/,
    );
  });

  it("refuses a state other than open or closed, naming the issue", () => {
    expect(() => draftIssues(draft([{ number: 7, state: "merged" }]))).toThrow(
      /#7 needs "state": "open" or "closed"/,
    );
  });

  it("refuses labels, a body or blockedBy of the wrong type, naming the issue", () => {
    expect(() =>
      draftIssues(draft([{ number: 3, state: "open", labels: "shape:impl" }])),
    ).toThrow(/#3 needs "labels" to be a list of strings/);
    expect(() =>
      draftIssues(draft([{ number: 3, state: "open", body: 4 }])),
    ).toThrow(/#3 needs "body" to be text/);
    expect(() =>
      draftIssues(draft([{ number: 3, state: "open", blockedBy: ["4"] }])),
    ).toThrow(/#3 needs "blockedBy" to be a list of whole issue numbers/);
  });
});
