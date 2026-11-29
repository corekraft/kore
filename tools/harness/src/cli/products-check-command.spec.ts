import { describe, expect, it } from "vitest";
import { testHarness } from "../testing/index.js";
import { run } from "./cli.js";

const REPO = "corekraft/kore";
const MAP = "/repo/docs/domains/context-map.md";
const ISSUE_LIST = [
  "issue",
  "list",
  "--repo",
  REPO,
  "--state",
  "open",
  "--limit",
  "1000",
  "--json",
  "number,labels",
];

/** The context map as the fake file system holds it: the product table and the exempt list. */
const MAP_TEXT = [
  "Prose above the tables.",
  "<!-- products:begin -->",
  "",
  "| Slug | Kind | Name | Items |",
  "| ---- | ---- | ---- | ----- |",
  "| images | domain | Images: supply and trust | #1565 |",
  "| none | none | No product yet | #1566 |",
  "",
  "<!-- products:end -->",
  "",
  "<!-- exempt:begin -->",
  "",
  "| Issue | Kind | Reason |",
  "| ----- | ---- | ------ |",
  "| #1122 | grilling-source | Filed for a grilling session |",
  "",
  "<!-- exempt:end -->",
].join("\n");

/** Open issues as gh lists them: a finding on #1600, a clean issue, a spec and an exempt one. */
const ISSUES = JSON.stringify([
  { number: 1565, labels: [{ name: "product-images" }] },
  { number: 1600, labels: [{ name: "bug" }] },
  { number: 1110, labels: [{ name: "spec" }] },
  { number: 1122, labels: [{ name: "paused" }] },
]);

/** A command harness over the context map, whose one gh read answers with the given stdout. */
function harnessWith(text: string, stdout: string = ISSUES) {
  return testHarness({
    files: { [MAP]: text },
    responses: [
      {
        match: (_command, args) => args[0] === "issue" && args[1] === "list",
        result: { stdout },
      },
    ],
  });
}

describe("products check, audit output", () => {
  it("prints each finding with its issue number, then the summary, and exits 0", async () => {
    const h = harnessWith(MAP_TEXT);

    const code = await run(["products", "check", "--repo", REPO], h.deps);

    expect(code).toBe(0);
    expect(h.out()).toBe(
      [
        "#1600: no product label; give it exactly one product-<slug> label from the products table",
        "audit: 4 open issues checked, 2 exempt, 1 finding. Audit mode reports findings and does not fail.",
        "",
      ].join("\n"),
    );
    expect(h.err()).toBe("");
  });

  it("says a clean repository has no findings, and still exits 0", async () => {
    const h = harnessWith(
      MAP_TEXT,
      JSON.stringify([
        { number: 1565, labels: [{ name: "product-images" }] },
        { number: 1122, labels: [{ name: "paused" }] },
      ]),
    );

    const code = await run(["products", "check", "--repo", REPO], h.deps);

    expect(code).toBe(0);
    expect(h.out()).toBe(
      "audit: 2 open issues checked, 1 exempt, 0 findings. Audit mode reports findings and does not fail.\n",
    );
  });

  it("--json prints one object with the repository, the mode, the counts and the findings", async () => {
    const h = harnessWith(MAP_TEXT);

    const code = await run(
      ["products", "check", "--repo", REPO, "--json"],
      h.deps,
    );

    expect(code).toBe(0);
    expect(h.out()).toBe(
      `${JSON.stringify({
        repo: REPO,
        mode: "audit",
        checked: 4,
        exempt: 2,
        findings: [
          {
            number: 1600,
            message:
              "no product label; give it exactly one product-<slug> label from the products table",
          },
        ],
      })}\n`,
    );
  });
});

describe("products check, read-only", () => {
  it("makes only the one read of open issues, and no write, through the runner", async () => {
    const h = harnessWith(MAP_TEXT);

    await run(["products", "check", "--repo", REPO], h.deps);

    expect(h.runner.calls.map((call) => call.args)).toEqual([ISSUE_LIST]);
  });
});

describe("products check refusals", () => {
  it("refuses without --repo, names the flag, and reads nothing", async () => {
    const h = harnessWith(MAP_TEXT);

    const code = await run(["products", "check"], h.deps);

    expect(code).toBe(1);
    expect(h.runner.calls).toEqual([]);
    expect(h.out()).toBe("");
    expect(h.err()).toBe(
      "Missing --repo: the check reads a repository's open issues, and a repository is named explicitly, never by default. Rerun with --repo <owner/name>.\n",
    );
  });

  it("refuses a malformed exempt list before any gh call, and names the line", async () => {
    const h = harnessWith(
      MAP_TEXT.replace(
        "| #1122 | grilling-source |",
        "| 1122 | grilling-source |",
      ),
    );

    const code = await run(["products", "check", "--repo", REPO], h.deps);

    expect(code).toBe(1);
    expect(h.runner.calls).toEqual([]);
    expect(h.err()).toMatch(/Issue "1122" on line \d+ must be #<number>/);
  });

  it("refuses an unreadable gh list and names the command, exiting 1", async () => {
    const h = testHarness({
      files: { [MAP]: MAP_TEXT },
      responses: [
        {
          match: (_command, args) => args[0] === "issue" && args[1] === "list",
          result: { stdout: "", code: 1, stderr: "HTTP 401" },
        },
      ],
    });

    const code = await run(["products", "check", "--repo", REPO], h.deps);

    expect(code).toBe(1);
    expect(h.err()).toBe(
      "gh issue list failed: HTTP 401. Check gh auth status, then rerun products check with the same flags.\n",
    );
  });
});
