import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  auditProductLabels,
  parseExemptTable,
  parseProductTable,
  readOpenIssues,
  ProductsError,
  type AuditReport,
  type ExemptRow,
  type ProductRow,
} from "../products/index.js";
import { testHarness } from "../testing/index.js";
import { checkCommand } from "./products-check-command.js";
import { guardRefusals, repoOf } from "./products-support.js";

vi.mock("../products/index.js", () => ({
  auditProductLabels: vi.fn(),
  parseExemptTable: vi.fn(),
  parseProductTable: vi.fn(),
  readOpenIssues: vi.fn(),
  ProductsError: class extends Error {},
}));
vi.mock("./products-support.js", () => ({
  guardRefusals: vi.fn(),
  repoOf: vi.fn(),
}));

const REPO = "corekraft/kore";
const MAP = "/repo/docs/domains/context-map.md";
const MAP_TEXT = "the context map text";
const ROWS: ProductRow[] = [
  { slug: "images", kind: "domain", name: "Images", items: [1565] },
];
const EXEMPT: ExemptRow[] = [
  { number: 1122, kind: "grilling-source", reason: "Grilling" },
];
const ISSUES = [{ number: 1600, labels: ["bug"] }];

/** A command context over a fake harness whose context map holds the given text. */
function contextWith(
  options: Record<string, string | boolean> = { repo: REPO },
  json = false,
) {
  const h = testHarness({ files: { [MAP]: MAP_TEXT } });
  return { h, context: { deps: h.deps, json, options } };
}

/** An audit report with one finding, as the audit returns it. */
function reportWith(
  findings: AuditReport["findings"],
  checked = 4,
  exempt = 2,
): AuditReport {
  return { checked, exempt, findings };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repoOf).mockReturnValue(REPO);
  // The command's refusals are guardRefusals' work, so this double only passes the run through.
  vi.mocked(guardRefusals).mockImplementation((context, run) => run(context));
  vi.mocked(parseProductTable).mockReturnValue(ROWS);
  vi.mocked(parseExemptTable).mockReturnValue(EXEMPT);
  vi.mocked(readOpenIssues).mockResolvedValue(ISSUES);
  vi.mocked(auditProductLabels).mockReturnValue(reportWith([]));
});

describe("products check wiring", () => {
  it("wraps its run in guardRefusals, so a refusal is reported there", async () => {
    const { context } = contextWith();

    await checkCommand.run(context);

    expect(guardRefusals).toHaveBeenCalledWith(context, expect.any(Function));
  });

  it("names the repository through repoOf, with the reason the check gives", async () => {
    const { context } = contextWith({ repo: REPO });

    await checkCommand.run(context);

    expect(repoOf).toHaveBeenCalledWith(
      { repo: REPO },
      expect.stringContaining("never by default"),
    );
  });

  it("parses the product table and the exempt list from the context map's text", async () => {
    const { context } = contextWith();

    await checkCommand.run(context);

    expect(parseProductTable).toHaveBeenCalledWith(MAP_TEXT);
    expect(parseExemptTable).toHaveBeenCalledWith(MAP_TEXT);
  });

  it("reads the open issues once, through the runner and the check's own command name", async () => {
    const { h, context } = contextWith();

    await checkCommand.run(context);

    expect(readOpenIssues).toHaveBeenCalledTimes(1);
    expect(readOpenIssues).toHaveBeenCalledWith(
      h.deps.runner,
      "/repo",
      REPO,
      "products check",
    );
  });

  it("audits the table, the exempt list and the open issues it read", async () => {
    const { context } = contextWith();

    await checkCommand.run(context);

    expect(auditProductLabels).toHaveBeenCalledWith({
      rows: ROWS,
      exempt: EXEMPT,
      openIssues: ISSUES,
    });
  });

  it("parses the table before it reads the issues, so a refused table makes no read", async () => {
    vi.mocked(parseProductTable).mockImplementation(() => {
      throw new ProductsError("The product table has no rows.");
    });
    const { context } = contextWith();

    await expect(checkCommand.run(context)).rejects.toThrow(
      "The product table has no rows.",
    );
    expect(readOpenIssues).not.toHaveBeenCalled();
  });

  it("propagates a refusal from repoOf, so guardRefusals can report it", async () => {
    vi.mocked(repoOf).mockImplementation(() => {
      throw new ProductsError("Missing --repo.");
    });
    const { context } = contextWith({});

    await expect(checkCommand.run(context)).rejects.toThrow("Missing --repo.");
    expect(readOpenIssues).not.toHaveBeenCalled();
  });
});

describe("products check output", () => {
  it("prints each finding as #<number>: message, then the audit summary, and returns 0", async () => {
    vi.mocked(auditProductLabels).mockReturnValue(
      reportWith([{ number: 1600, message: "no product label" }]),
    );
    const { h, context } = contextWith();

    const code = await checkCommand.run(context);

    expect(code).toBe(0);
    expect(h.out()).toBe(
      [
        "#1600: no product label",
        "audit: 4 open issues checked, 2 exempt, 1 finding. Audit mode reports findings and does not fail.",
        "",
      ].join("\n"),
    );
    expect(h.err()).toBe("");
  });

  it("uses the singular where a count is one, and the plural elsewhere", async () => {
    vi.mocked(auditProductLabels).mockReturnValue(reportWith([], 1, 0));
    const { h, context } = contextWith();

    await checkCommand.run(context);

    expect(h.out()).toBe(
      "audit: 1 open issue checked, 0 exempt, 0 findings. Audit mode reports findings and does not fail.\n",
    );
  });

  it("--json prints one object with the repository, the mode, the counts and the findings", async () => {
    vi.mocked(auditProductLabels).mockReturnValue(
      reportWith([{ number: 1600, message: "no product label" }]),
    );
    const { h, context } = contextWith({ repo: REPO }, true);

    const code = await checkCommand.run(context);

    expect(code).toBe(0);
    expect(h.out()).toBe(
      `${JSON.stringify({
        repo: REPO,
        mode: "audit",
        checked: 4,
        exempt: 2,
        findings: [{ number: 1600, message: "no product label" }],
      })}\n`,
    );
  });
});
