import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  auditPrPaths,
  linkedIssuesOf,
  ownersFrom,
  parseCrossDomainTable,
  parseProductTable,
  ProductsError,
  readCharters,
  readIssueLabels,
  readPullRequest,
  type PrPathsReport,
} from "../products/index.js";
import { commandDeps } from "./products-pr-paths-command-support.js";
import { prPathsCommand } from "./products-pr-paths-command.js";
import { guardRefusals, repoOf } from "./products-support.js";

vi.mock("../products/index.js", () => ({
  auditPrPaths: vi.fn(),
  linkedIssuesOf: vi.fn(),
  ownersFrom: vi.fn(),
  parseCrossDomainTable: vi.fn(),
  parseProductTable: vi.fn(),
  readCharters: vi.fn(),
  readIssueLabels: vi.fn(),
  readPullRequest: vi.fn(),
  ProductsError: class extends Error {},
}));
vi.mock("./products-support.js", () => ({
  guardRefusals: vi.fn(),
  repoOf: vi.fn(),
}));

const REPO = "corekraft/kore";
const ROOT = "/repo";
const MAP = "/repo/docs/domains/context-map.md";
const MAP_TEXT = "the context map text";
const ROWS = [
  { slug: "factory", kind: "domain" as const, name: "Factory", items: [] },
];
const CROSS = [{ slug: "ship-an-app", owns: ["tools/*/contracts/ship/**"] }];
const CHARTERS = [
  {
    file: "docs/domains/images/CHARTER.md",
    domain: "images",
    owns: ["tools/kore/src/images/**"],
  },
];
const OWNERS = [
  { name: "images", owns: ["tools/kore/src/images/**"] },
  { name: "ship-an-app", owns: ["tools/*/contracts/ship/**"] },
];
const CHANGED = [
  "docs/domains/factory/CHARTER.md",
  "tools/kore/src/images/x.ts",
  "AGENTS.md",
];

/** A command context over fake deps whose file system holds the context map. */
function contextWith(
  options: Record<string, string | boolean> = { repo: REPO },
  json = false,
  operand: string | undefined = "12",
) {
  const h = commandDeps(ROOT, { [MAP]: MAP_TEXT });
  return { h, context: { deps: h.deps, json, options, operand } };
}

/** An audit report for PR #12, as the audit returns it when it checks the paths. */
function auditedReport(outside: PrPathsReport["outside"]): PrPathsReport {
  return {
    pr: 12,
    issue: 34,
    product: "factory",
    checked: CHANGED.length,
    outside,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repoOf).mockReturnValue(REPO);
  // The command's refusals are guardRefusals' work, so this double only passes the run through.
  vi.mocked(guardRefusals).mockImplementation((context, run) => run(context));
  vi.mocked(parseProductTable).mockReturnValue(ROWS);
  vi.mocked(parseCrossDomainTable).mockReturnValue(CROSS);
  vi.mocked(readCharters).mockResolvedValue(CHARTERS);
  vi.mocked(ownersFrom).mockReturnValue(OWNERS);
  vi.mocked(readPullRequest).mockResolvedValue({
    body: "Refs #34",
    files: CHANGED,
  });
  vi.mocked(linkedIssuesOf).mockReturnValue([34]);
  vi.mocked(readIssueLabels).mockResolvedValue(["product-factory"]);
  vi.mocked(auditPrPaths).mockReturnValue(
    auditedReport([
      { path: "tools/kore/src/images/x.ts", owners: ["images"] },
      { path: "AGENTS.md", owners: ["platform"] },
    ]),
  );
});

describe("products pr-paths, reading the repository and the PR", () => {
  it("wraps its run in guardRefusals, so a refusal is reported there", async () => {
    const { context } = contextWith();

    await prPathsCommand.run(context);

    expect(guardRefusals).toHaveBeenCalledWith(context, expect.any(Function));
  });

  it("names the repository through repoOf, with the reason the audit gives", async () => {
    const { context } = contextWith({ repo: REPO });

    await prPathsCommand.run(context);

    expect(repoOf).toHaveBeenCalledWith(
      { repo: REPO },
      expect.stringContaining("never by default"),
    );
  });

  it("refuses a missing PR number before any read, with the usage", async () => {
    const { context } = contextWith({ repo: REPO });

    await expect(
      prPathsCommand.run({ ...context, operand: undefined }),
    ).rejects.toThrow(
      "Missing or invalid PR number. Run `harness products pr-paths <pr> --repo <owner/name>`.",
    );
    expect(readPullRequest).not.toHaveBeenCalled();
  });

  it("refuses a PR number that is not digits, the same as a missing one", async () => {
    const { context } = contextWith({ repo: REPO });

    await expect(
      prPathsCommand.run({ ...context, operand: "12a" }),
    ).rejects.toThrow("Missing or invalid PR number.");
    expect(readPullRequest).not.toHaveBeenCalled();
  });

  it("reads the products table, the cross-domain table and the charters from the context map's text", async () => {
    const { h, context } = contextWith();

    await prPathsCommand.run(context);

    expect(parseProductTable).toHaveBeenCalledWith(MAP_TEXT);
    expect(parseCrossDomainTable).toHaveBeenCalledWith(MAP_TEXT);
    expect(readCharters).toHaveBeenCalledWith(h.deps.fs, ROOT, ROWS, MAP_TEXT);
  });

  it("reads the pull request through the runner, for the named repository and the operand's number", async () => {
    const { h, context } = contextWith();

    await prPathsCommand.run(context);

    expect(readPullRequest).toHaveBeenCalledWith(h.deps.runner, ROOT, REPO, 12);
  });

  it("refuses a read the gh call failed, so guardRefusals can report it and no audit runs", async () => {
    vi.mocked(readPullRequest).mockRejectedValue(
      new ProductsError("gh pr view failed for PR #12: no pull request found."),
    );
    const { context } = contextWith();

    await expect(prPathsCommand.run(context)).rejects.toThrow(
      "gh pr view failed for PR #12: no pull request found.",
    );
    expect(auditPrPaths).not.toHaveBeenCalled();
  });
});

describe("products pr-paths, the linked issue", () => {
  it("reads the labels of the one issue the body links, for the named repository", async () => {
    const { h, context } = contextWith();

    await prPathsCommand.run(context);

    expect(linkedIssuesOf).toHaveBeenCalledWith("Refs #34");
    expect(readIssueLabels).toHaveBeenCalledWith(h.deps.runner, ROOT, REPO, 34);
  });

  it("reads no labels when the body links several issues, and audits with them as several", async () => {
    vi.mocked(linkedIssuesOf).mockReturnValue([5, 6]);
    const { context } = contextWith();

    await prPathsCommand.run(context);

    expect(readIssueLabels).not.toHaveBeenCalled();
    expect(auditPrPaths).toHaveBeenCalledWith({
      pr: 12,
      linked: { status: "several", numbers: [5, 6] },
      changed: CHANGED,
      rows: ROWS,
      owners: OWNERS,
    });
  });

  it("reads no issue when the body links none, and audits with none", async () => {
    vi.mocked(linkedIssuesOf).mockReturnValue([]);
    const { context } = contextWith();

    await prPathsCommand.run(context);

    expect(readIssueLabels).not.toHaveBeenCalled();
    expect(auditPrPaths).toHaveBeenCalledWith({
      pr: 12,
      linked: { status: "none" },
      changed: CHANGED,
      rows: ROWS,
      owners: OWNERS,
    });
  });

  it("audits the pull request's paths against the owners, with the one issue's labels", async () => {
    const { context } = contextWith();

    await prPathsCommand.run(context);

    expect(ownersFrom).toHaveBeenCalledWith(CHARTERS, CROSS);
    expect(auditPrPaths).toHaveBeenCalledWith({
      pr: 12,
      linked: { status: "one", number: 34, labels: ["product-factory"] },
      changed: CHANGED,
      rows: ROWS,
      owners: OWNERS,
    });
  });
});

describe("products pr-paths, the text report", () => {
  it("prints each changed path outside the product's owns with its owners, then the summary, and returns 0", async () => {
    const { h, context } = contextWith();

    const code = await prPathsCommand.run(context);

    expect(code).toBe(0);
    expect(h.out()).toBe(
      [
        "PR #12 (issue #34, product-factory): 2 changed paths outside its owns",
        "  tools/kore/src/images/x.ts: owned by images",
        "  AGENTS.md: owned by platform",
        "audit: 3 changed paths checked, 2 outside. Audit mode reports findings and does not fail.",
        "",
      ].join("\n"),
    );
    expect(h.err()).toBe("");
  });

  it("names a path no domain owns as owned by no domain, not as an error", async () => {
    vi.mocked(auditPrPaths).mockReturnValue(
      auditedReport([{ path: "tools/loose.ts", owners: [] }]),
    );
    const { h, context } = contextWith();

    const code = await prPathsCommand.run(context);

    expect(code).toBe(0);
    expect(h.out()).toContain("  tools/loose.ts: owned by no domain\n");
  });

  it("says every changed path is inside the product's owns, with the singular where a count is one", async () => {
    vi.mocked(auditPrPaths).mockReturnValue({
      pr: 12,
      issue: 34,
      product: "factory",
      checked: 1,
      outside: [],
    });
    const { h, context } = contextWith();

    await prPathsCommand.run(context);

    expect(h.out()).toBe(
      [
        "PR #12 (issue #34, product-factory): every changed path is inside its owns",
        "audit: 1 changed path checked, 0 outside. Audit mode reports findings and does not fail.",
        "",
      ].join("\n"),
    );
  });

  it("prints the reason a PR was not audited, with its fix, and exits 0", async () => {
    vi.mocked(auditPrPaths).mockReturnValue({
      pr: 12,
      issue: 34,
      checked: 0,
      outside: [],
      reason:
        "issue #34 carries no product label; give it exactly one product-<slug> label from the products table",
    });
    const { h, context } = contextWith();

    const code = await prPathsCommand.run(context);

    expect(code).toBe(0);
    expect(h.out()).toBe(
      [
        "PR #12: not audited, issue #34 carries no product label; give it exactly one product-<slug> label from the products table",
        "audit: 0 changed paths checked, 0 outside. Audit mode reports findings and does not fail.",
        "",
      ].join("\n"),
    );
  });
});

describe("products pr-paths, --json", () => {
  it("prints one object with the repository, the mode, the PR, the issue, the product and the outside paths", async () => {
    const { h, context } = contextWith({ repo: REPO }, true);

    const code = await prPathsCommand.run(context);

    expect(code).toBe(0);
    expect(JSON.parse(h.out())).toEqual({
      repo: REPO,
      mode: "audit",
      pr: 12,
      issue: 34,
      product: "factory",
      checked: 3,
      outside: [
        { path: "tools/kore/src/images/x.ts", owners: ["images"] },
        { path: "AGENTS.md", owners: ["platform"] },
      ],
    });
  });
});
