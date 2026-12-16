import { describe, expect, it, vi } from "vitest";
import { testHarness } from "../testing/index.js";
import { run } from "./cli.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

vi.mock("./domains.js", async () => ({
  domains: {
    products: (await import("./products-commands.js")).productCommands,
  },
}));

const REPO = "corekraft/kore";
const MAP = "/repo/docs/domains/context-map.md";
const LABEL_LIST = [
  "label",
  "list",
  "--repo",
  REPO,
  "--limit",
  "1000",
  "--json",
  "name",
];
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
const UNLABELLED = JSON.stringify([
  { number: 1565, labels: [] },
  { number: 1566, labels: [{ name: "bug" }] },
]);
const LABELLED = JSON.stringify([
  { number: 1565, labels: [{ name: "product-images" }] },
  { number: 1566, labels: [{ name: "bug" }, { name: "product-none" }] },
]);

const TABLE = [
  "Prose above the table.",
  "<!-- products:begin -->",
  "",
  "| Slug | Kind | Name | Items |",
  "| ---- | ---- | ---- | ----- |",
  "| images | domain | Images: supply and trust | #1565 |",
  "| none | none | No product yet | #1566 |",
  "",
  "<!-- products:end -->",
].join("\n");

function harnessWith(labels: string[], issues: string) {
  return testHarness({
    files: { [MAP]: TABLE },
    responses: [
      {
        match: (_command, args) => args[0] === "label" && args[1] === "list",
        result: { stdout: JSON.stringify(labels.map((name) => ({ name }))) },
      },
      {
        match: (_command, args) => args[0] === "issue" && args[1] === "list",
        result: { stdout: issues },
      },
    ],
  });
}

describe("products apply, dry run and reruns", () => {
  it("--dry-run prints each label and issue edit it would make, and makes no gh write", async () => {
    const h = harnessWith([], UNLABELLED);

    const code = await run(
      ["products", "apply", "--repo", REPO, "--dry-run"],
      h.deps,
    );

    expect(code).toBe(0);
    expect(h.runner.calls.map((call) => call.args)).toEqual([
      LABEL_LIST,
      ISSUE_LIST,
    ]);
    expect(h.out()).toBe(
      [
        "would create label product-images",
        "would create label product-none",
        "would edit #1565: add product-images",
        "would edit #1566: add product-none",
        "dry run: nothing was written",
        "",
      ].join("\n"),
    );
    expect(h.err()).toBe("");
  });

  it("a rerun over a repository already labelled makes no write call and says nothing changed", async () => {
    const h = harnessWith(["product-images", "product-none"], LABELLED);

    const code = await run(["products", "apply", "--repo", REPO], h.deps);

    expect(code).toBe(0);
    expect(h.runner.calls.map((call) => call.args)).toEqual([
      LABEL_LIST,
      ISSUE_LIST,
    ]);
    expect(h.out()).toBe(
      "no changes: every table item already carries its product label\n",
    );
  });
});

describe("products apply, a real run", () => {
  it("creates the missing labels, then edits each issue, and prints each change", async () => {
    const h = harnessWith([], UNLABELLED);

    const code = await run(["products", "apply", "--repo", REPO], h.deps);

    expect(code).toBe(0);
    expect(h.runner.calls.map((call) => call.args)).toEqual([
      LABEL_LIST,
      ISSUE_LIST,
      [
        "label",
        "create",
        "product-images",
        "--repo",
        REPO,
        "--color",
        "c5def5",
        "--description",
        "Product: Images: supply and trust",
      ],
      [
        "label",
        "create",
        "product-none",
        "--repo",
        REPO,
        "--color",
        "c5def5",
        "--description",
        "Product: No product yet",
      ],
      [
        "issue",
        "edit",
        "1565",
        "--repo",
        REPO,
        "--add-label",
        "product-images",
      ],
      ["issue", "edit", "1566", "--repo", REPO, "--add-label", "product-none"],
    ]);
    expect(h.out()).toBe(
      [
        "created label product-images",
        "created label product-none",
        "edited #1565: add product-images",
        "edited #1566: add product-none",
        "",
      ].join("\n"),
    );
  });

  it("an --override applies its product in place of the table's, and the one label it names is created once", async () => {
    const h = harnessWith([], UNLABELLED);

    const code = await run(
      ["products", "apply", "--repo", REPO, "--override", "1565=none"],
      h.deps,
    );

    expect(code).toBe(0);
    expect(h.out()).toBe(
      [
        "created label product-none",
        "edited #1565: add product-none",
        "edited #1566: add product-none",
        "",
      ].join("\n"),
    );
  });
});

describe("products apply, --json", () => {
  it("--json prints the plan as one object, with the repository and whether it was a dry run", async () => {
    const h = harnessWith([], UNLABELLED);

    const code = await run(
      ["products", "apply", "--repo", REPO, "--dry-run", "--json"],
      h.deps,
    );

    expect(code).toBe(0);
    expect(h.out()).toBe(
      `${JSON.stringify({
        repo: REPO,
        dryRun: true,
        creates: [
          {
            name: "product-images",
            color: "c5def5",
            description: "Product: Images: supply and trust",
          },
          {
            name: "product-none",
            color: "c5def5",
            description: "Product: No product yet",
          },
        ],
        writes: [
          { number: 1565, slug: "images", add: ["product-images"], remove: [] },
          { number: 1566, slug: "none", add: ["product-none"], remove: [] },
        ],
        skipped: [],
      })}\n`,
    );
  });
});

describe("products apply refusals", () => {
  it("refuses without --repo, names the flag, and reads nothing", async () => {
    const h = harnessWith([], UNLABELLED);

    const code = await run(["products", "apply"], h.deps);

    expect(code).toBe(1);
    expect(h.runner.calls).toEqual([]);
    expect(h.out()).toBe("");
    expect(h.err()).toBe(
      "Missing --repo: product labels change a repository's labels and issues, so it is named explicitly, never by default. Rerun with --repo <owner/name>.\n",
    );
  });

  it("refuses an --override that is not <issue>=<slug>, and reads nothing", async () => {
    const h = harnessWith([], UNLABELLED);

    const code = await run(
      ["products", "apply", "--repo", REPO, "--override", "1565"],
      h.deps,
    );

    expect(code).toBe(1);
    expect(h.runner.calls).toEqual([]);
    expect(h.err()).toBe(
      '--override "1565" must be <issue>=<slug>, such as 1565=factory.\n',
    );
  });

  it("stops at a failed gh edit, names the issue, and exits 1", async () => {
    const h = testHarness({
      files: { [MAP]: TABLE },
      responses: [
        {
          match: (_command, args) => args[0] === "label" && args[1] === "list",
          result: { stdout: "[]" },
        },
        {
          match: (_command, args) => args[0] === "issue" && args[1] === "list",
          result: { stdout: UNLABELLED },
        },
        {
          match: (_command, args) => args[0] === "issue" && args[1] === "edit",
          result: { stderr: "HTTP 403", code: 1 },
        },
      ],
    });

    const code = await run(["products", "apply", "--repo", REPO], h.deps);

    expect(code).toBe(1);
    expect(h.err()).toBe(
      "gh issue edit failed for issue 1565: HTTP 403. Check gh auth status, then rerun products apply with the same flags; labels already in place are skipped.\n",
    );
  });
});
