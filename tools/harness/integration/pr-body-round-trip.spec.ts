import { describe, expect, it } from "vitest";
import { run } from "../src/cli/index.js";
import { parseDeclaration, renderPrBody } from "../src/judge/index.js";
import { testHarness, type TestHarness } from "../src/testing/index.js";

const ORIGINAL_SUMMARY = "Old summary of the change.";
const SUMMARY = "Rewritten summary of the widened change.";
const EVIDENCE =
  "## Evidence\n\nHead: `abc`\n\n### Run\n\n`mise run harness-check` exits 0\n\n";
const PR_BODY = ["pr", "body", "2877"];
const BUNDLE = "file:///repo/tools/harness/skills/bin/harness.mjs";

function originalBody(): string {
  const { body } = renderPrBody({
    body: ORIGINAL_SUMMARY,
    pattern: "feature-flagged",
    issue: 2877,
    closes: false,
    idea: "0042",
  });
  return body.replace(/^(Refs #2877)/m, `${EVIDENCE}$1`);
}

function restOf(body: string): string {
  return body.slice(body.indexOf("## Evidence"));
}

function harnessOpenWith(body: string): TestHarness {
  const h = testHarness({
    env: { KORE_ROLE: "writer", KORE_AGENT: "pr-body-check" },
    responses: [
      {
        match: (command, args) => command === "git" && args[0] === "rev-parse",
        result: { stdout: "/repo/.git\n" },
      },
      {
        match: (command, args) => command === "git" && args.includes("get-url"),
        result: { stdout: "git@github.com:corekraft/kore.git\n" },
      },
      {
        match: (command, args) => command === "gh" && args[1] === "view",
        result: { stdout: JSON.stringify({ body, state: "OPEN" }) },
      },
    ],
  });
  h.deps.bundleUrl = BUNDLE;
  return h;
}

function bodiesEdited(h: TestHarness): string[] {
  return h.runner.calls
    .filter((call) => call.command === "gh" && call.args[1] === "edit")
    .map((call) => call.options?.input ?? "");
}

describe("a body pr body rewrites reads the same declaration the precheck reads", () => {
  it("keeps the declaration and the Evidence section when only the summary changes", async () => {
    const original = originalBody();
    const h = harnessOpenWith(original);

    expect(await run([...PR_BODY, "--body", SUMMARY], h.deps)).toBe(0);

    const [edited = ""] = bodiesEdited(h);
    expect(edited).toContain(SUMMARY);
    expect(edited).not.toContain(ORIGINAL_SUMMARY);
    expect(edited).toContain("(pr body)");
    expect(edited.endsWith(restOf(original))).toBe(true);
    expect(parseDeclaration(edited)).toEqual(parseDeclaration(original));
  });

  it("refuses a summary that carries a declaration line, naming it, and edits nothing", async () => {
    const h = harnessOpenWith(originalBody());

    expect(
      await run(
        [
          ...PR_BODY,
          "--body",
          `${SUMMARY}\nSafety pattern: no-behaviour-change`,
        ],
        h.deps,
      ),
    ).toBe(1);

    expect(h.err()).toContain('"Safety pattern: no-behaviour-change"');
    expect(bodiesEdited(h)).toEqual([]);
  });
});
