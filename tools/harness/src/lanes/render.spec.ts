import { describe, expect, it } from "vitest";
import { LanesError } from "./lanes-error.js";
import type { BdWrite } from "./plan.js";
import { describeWrite } from "./render.js";

/** Lets a write of an op the planner never makes reach the renderer, as a bug would, without a cast. */
function passesAsWrite(value: unknown): value is BdWrite {
  return typeof value === "object" && value !== null && "op" in value;
}

describe("the text form of a planned write", () => {
  it("names a create by its id, priority, quoted title and labels, in the order the planner gave", () => {
    const write: BdWrite = {
      op: "create",
      id: "kore-42",
      title: "#42 Add the graph",
      priority: 2,
      labels: ["lane-plan18-graph", "gh-42"],
      externalRef: "gh-42",
      description: "desc",
    };
    expect(describeWrite(write)).toBe(
      'create kore-42 P2 "#42 Add the graph" labels=lane-plan18-graph,gh-42',
    );
  });

  it("names a blocks edge with the blocked item first, as `dep <blocked> on <blocker>`", () => {
    expect(
      describeWrite({ op: "blocks", blocked: "kore-12", blocker: "kore-11" }),
    ).toBe("dep kore-12 on kore-11");
  });

  it("names a close with its id and the reason in parentheses", () => {
    expect(
      describeWrite({
        op: "close",
        id: "kore-7",
        reason: "GitHub issue #7 is closed",
      }),
    ).toBe("close kore-7 (GitHub issue #7 is closed)");
  });

  it("quotes a title that holds a quote, so the line stays one unambiguous field", () => {
    const line = describeWrite({
      op: "create",
      id: "kore-3",
      title: '#3 say "hi"',
      priority: 0,
      labels: [],
      externalRef: "gh-3",
      description: "",
    });
    expect(line).toBe('create kore-3 P0 "#3 say \\"hi\\"" labels=');
  });

  it("throws a plain Error, not a LanesError, for a write it does not know, since that is a bug to propagate", () => {
    const unknown: unknown = { op: "reopen", id: "kore-1" };
    if (!passesAsWrite(unknown)) {
      throw new Error("the fixture must pass as a write");
    }
    expect(() => describeWrite(unknown)).toThrow(
      /unknown planned write.*reopen/,
    );
    expect(() => describeWrite(unknown)).not.toThrow(LanesError);
  });
});
