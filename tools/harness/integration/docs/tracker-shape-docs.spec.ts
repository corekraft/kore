import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The tracker's vocabulary docs name the shape labels and the hot-file edge label exactly as the
// GitHub labels are named (ADR 0192, issue #2168). A rename in one place must fail here.
const ROOT = resolve(import.meta.dirname, "../../../..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

const SHAPE_LABELS = [
  "shape:decision",
  "shape:contract",
  "shape:impl",
  "shape:live-proof",
  "shape:activation",
  "shape:dev-tooling",
];
const EDGE_LABEL = "edge:hot-file";

/** The body of one `## ` section: from its heading to the next `## ` heading or the end. */
function section(markdown: string, heading: string): string {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line === `## ${heading}`);
  if (start === -1) {
    return "";
  }
  const next = lines.findIndex(
    (line, index) => index > start && line.startsWith("## "),
  );
  return lines.slice(start + 1, next === -1 ? undefined : next).join("\n");
}

/** Every backticked label in a text, in order of appearance, without duplicates. */
function labelsIn(text: string): string[] {
  const labels = [...text.matchAll(/`((?:shape|edge):[a-z-]+)`/g)].map(
    (m) => m[1] ?? "",
  );
  return [...new Set(labels)];
}

describe("the triage label docs name the shape and hot-file labels", () => {
  it("lists exactly the six shape labels and the hot-file edge label in a Shape labels section", () => {
    const body = section(read("docs/agents/triage-labels.md"), "Shape labels");
    expect(labelsIn(body)).toEqual([...SHAPE_LABELS, EDGE_LABEL]);
  });
});

describe("the issue tracker docs say how tickets use shape labels", () => {
  const tracker = read("docs/agents/issue-tracker.md");
  const body = section(tracker, "Shape labels and the Files section");

  it("has a section on shape labels and the Files section", () => {
    expect(body).not.toBe("");
  });

  it("names the six shape labels and the hot-file edge label, and nothing else", () => {
    expect(labelsIn(body)).toEqual([...SHAPE_LABELS, EDGE_LABEL]);
  });

  it("requires exactly one shape label and a Files section on every ticket", () => {
    expect(body).toContain("exactly one shape label");
    expect(body).toContain("`## Files`");
  });

  it("derives an edge's kind from the blocked ticket's shape, not by hand", () => {
    expect(body).toContain("needed-to-prove");
    expect(body).toContain("needed-to-build");
    expect(body).toContain("`shape:live-proof` or `shape:activation`");
    expect(body).toContain("never typed by hand");
  });

  it("marks a blocked-by link that exists only because two tickets share a file with edge:hot-file", () => {
    expect(body).toContain("exists only because two tickets share a file");
    expect(body).toContain("## Edges");
  });
});
