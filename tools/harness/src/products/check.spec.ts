import { describe, expect, it } from "vitest";
import { auditProductLabels } from "./check.js";
import type { ExemptRow } from "./exempt.js";
import type { OpenIssue } from "./plan.js";
import type { ProductRow } from "./table.js";

const ROWS: ProductRow[] = [
  { slug: "images", kind: "domain", name: "Images", items: [1565] },
  { slug: "none", kind: "none", name: "No product yet", items: [1566] },
];

const EXEMPT: ExemptRow[] = [
  { number: 1122, kind: "grilling-source", reason: "Filed for a grilling" },
];

/** An open issue with the given number and label names. */
function issue(number: number, ...labels: string[]): OpenIssue {
  return { number, labels };
}

function audit(openIssues: OpenIssue[], exempt: ExemptRow[] = []) {
  return auditProductLabels({ rows: ROWS, exempt, openIssues });
}

describe("auditProductLabels, clean issues", () => {
  it("finds nothing in an open issue with exactly one product label the table lists", () => {
    const report = audit([issue(1565, "bug", "product-images")]);

    expect(report).toEqual({ checked: 1, exempt: 0, findings: [] });
  });

  it("accepts product-none on an issue the none row gives its reason for", () => {
    const report = audit([issue(1566, "product-none")]);

    expect(report.findings).toEqual([]);
  });
});

describe("auditProductLabels, findings", () => {
  it("reports an open issue with no product label, and says how to fix it", () => {
    const report = audit([issue(1600, "bug", "horizon:next")]);

    expect(report.findings).toEqual([
      {
        number: 1600,
        message:
          "no product label; give it exactly one product-<slug> label from the products table",
      },
    ]);
  });

  it("reports an open issue with two product labels, and names both", () => {
    const report = audit([issue(1601, "product-images", "product-none")]);

    expect(report.findings).toEqual([
      {
        number: 1601,
        message:
          "carries 2 product labels (product-images, product-none); keep exactly one",
      },
    ]);
  });

  it("reports a product label whose slug the products table does not list", () => {
    const report = audit([issue(1602, "product-bogus")]);

    expect(report.findings).toEqual([
      {
        number: 1602,
        message:
          "product-bogus names no product in the products table; use a slug from the table",
      },
    ]);
  });

  it("reports product-none on an issue the none row gives no reason for", () => {
    const report = audit([issue(1603, "product-none")]);

    expect(report.findings).toEqual([
      {
        number: 1603,
        message:
          "product-none without a reason; list it in the none row of the products table, or give it a product",
      },
    ]);
  });

  it("reports the findings for the issues that have them, in issue-number order", () => {
    const report = audit([
      issue(1700, "product-bogus"),
      issue(1650),
      issue(1620, "product-images"),
    ]);

    expect(report.findings.map((finding) => finding.number)).toEqual([
      1650, 1700,
    ]);
    expect(report.checked).toBe(3);
  });
});

describe("auditProductLabels, exempt items", () => {
  it("exempts a spec, a concept rollup and a listed exempt issue, and never reports them", () => {
    const report = audit(
      [
        issue(1110, "spec"),
        issue(1479, "horizon:next", "concept"),
        issue(1122, "ready-for-agent", "paused"),
      ],
      EXEMPT,
    );

    expect(report).toEqual({ checked: 3, exempt: 3, findings: [] });
  });

  it("reports an exempt row whose issue is no longer open, so the list does not rot", () => {
    const report = audit([issue(1565, "product-images")], EXEMPT);

    expect(report.findings).toEqual([
      {
        number: 1122,
        message:
          "exempt list names #1122, which is not an open issue; remove its row from the exempt list",
      },
    ]);
  });

  it("still reports an unlabelled issue the exempt list does not cover, and counts the exempt ones apart", () => {
    const report = audit(
      [issue(1122, "paused"), issue(1483, "needs-triage"), issue(1700)],
      EXEMPT,
    );

    expect(report.exempt).toBe(1);
    expect(report.findings.map((finding) => finding.number)).toEqual([
      1483, 1700,
    ]);
  });
});
