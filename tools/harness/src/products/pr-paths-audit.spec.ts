import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchesGlob } from "node:path";
import { auditPrPaths } from "./pr-paths.js";
import { fakeGlob, input, OWNERS, oneIssue } from "./pr-paths.fixtures.js";

vi.mock("node:path", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:path")>()),
  matchesGlob: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(matchesGlob).mockImplementation(fakeGlob);
});

describe("auditPrPaths, when the body links no issue or several", () => {
  it("reports a pull request whose body links no issue as not audited, with the fix, not as an error", () => {
    expect(
      auditPrPaths(
        input({ linked: { status: "none" }, changed: ["AGENTS.md"] }),
      ),
    ).toEqual({
      pr: 12,
      checked: 0,
      outside: [],
      reason:
        "the body links no issue: add a Refs #<n> line that names the issue, then rerun",
    });
  });

  it("reports a pull request that links several distinct issues as not audited, naming them, with the fix", () => {
    expect(
      auditPrPaths(
        input({
          linked: { status: "several", numbers: [5, 6] },
          changed: ["AGENTS.md"],
        }),
      ),
    ).toEqual({
      pr: 12,
      checked: 0,
      outside: [],
      reason:
        "the body links 2 issues (#5, #6); keep one Refs #<n> line that names the issue this pull request delivers, then rerun",
    });
  });
});

describe("auditPrPaths, when the linked issue's labels name no product to check", () => {
  it("reports a linked issue with no product label as unlabelled, not as an error", () => {
    expect(auditPrPaths(input({ linked: oneIssue(["bug"]) }))).toEqual({
      pr: 12,
      issue: 34,
      checked: 0,
      outside: [],
      reason:
        "issue #34 carries no product label; give it exactly one product-<slug> label from the products table",
    });
  });

  it("reports a linked issue with several product labels, naming them", () => {
    expect(
      auditPrPaths(
        input({
          linked: oneIssue(["product-images", "product-factory"]),
        }),
      ),
    ).toEqual({
      pr: 12,
      issue: 34,
      checked: 0,
      outside: [],
      reason:
        "issue #34 carries 2 product labels (product-images, product-factory); keep exactly one",
    });
  });

  it("reports product-none as owning no paths, so nothing is checked against it", () => {
    expect(auditPrPaths(input({ linked: oneIssue(["product-none"]) }))).toEqual(
      {
        pr: 12,
        issue: 34,
        checked: 0,
        outside: [],
        reason:
          "issue #34 carries product-none, which owns no paths, so no path can be checked against it; give the issue its product",
      },
    );
  });

  it("reports a product label whose slug the products table does not list, with the fix", () => {
    expect(auditPrPaths(input({ linked: oneIssue(["product-nope"]) }))).toEqual(
      {
        pr: 12,
        issue: 34,
        checked: 0,
        outside: [],
        reason:
          "product-nope names no product in the products table; use a slug from the table",
      },
    );
  });
});

describe("auditPrPaths, when the product has no owns to check against", () => {
  it("reports a product with no owns globs to check against, with the fix", () => {
    const withoutFactory = OWNERS.filter((owner) => owner.name !== "factory");

    expect(auditPrPaths(input({ owners: withoutFactory }))).toEqual({
      pr: 12,
      issue: 34,
      checked: 0,
      outside: [],
      reason:
        "product-factory has no owns: globs to check against; write its charter's owns: list, then rerun",
    });
  });

  it("reports a domain whose charter lists an empty owns as having no owns, not every path outside it", () => {
    const emptyFactory = OWNERS.map((owner) =>
      owner.name === "factory" ? { ...owner, owns: [] } : owner,
    );

    expect(
      auditPrPaths(
        input({
          owners: emptyFactory,
          changed: ["docs/domains/factory/x.md", "AGENTS.md"],
        }),
      ),
    ).toEqual({
      pr: 12,
      issue: 34,
      checked: 0,
      outside: [],
      reason:
        "product-factory has no owns: globs to check against; write its charter's owns: list, then rerun",
    });
  });

  it("reports a cross-domain product whose table row lists an empty owns, with the cross-domain fix", () => {
    const emptyShip = OWNERS.map((owner) =>
      owner.name === "ship-an-app" ? { ...owner, owns: [] } : owner,
    );

    expect(
      auditPrPaths(
        input({
          linked: oneIssue(["product-ship-an-app"]),
          owners: emptyShip,
          changed: ["AGENTS.md"],
        }),
      ),
    ).toEqual({
      pr: 12,
      issue: 34,
      checked: 0,
      outside: [],
      reason:
        "product-ship-an-app has no owns: globs to check against; list its owned globs in the cross-domain table, then rerun",
    });
  });
});

describe("auditPrPaths, the changed paths outside the product", () => {
  it("reports each changed path outside the product's owns, with the domains that own it", () => {
    const report = auditPrPaths(
      input({
        changed: [
          "docs/domains/factory/CHARTER.md",
          "tools/kore/src/images/x.ts",
          "AGENTS.md",
        ],
      }),
    );

    expect(report).toEqual({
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

  it("reports nothing outside when every changed path is inside the product's owns", () => {
    const report = auditPrPaths(
      input({ changed: ["docs/domains/factory/x.md"] }),
    );

    expect(report).toEqual({
      pr: 12,
      issue: 34,
      product: "factory",
      checked: 1,
      outside: [],
    });
  });

  it("checks a cross-domain product's paths against its own owns globs", () => {
    const report = auditPrPaths(
      input({
        linked: oneIssue(["product-ship-an-app"]),
        changed: [
          "tools/kore/integration/contracts/ship-an-app/a.ts",
          "tools/kore/src/images/x.ts",
        ],
      }),
    );

    expect(report).toEqual({
      pr: 12,
      issue: 34,
      product: "ship-an-app",
      checked: 2,
      outside: [{ path: "tools/kore/src/images/x.ts", owners: ["images"] }],
    });
  });
});

describe("auditPrPaths, the owners of a path outside the product", () => {
  it("names every owner of a path outside the product's owns", () => {
    const report = auditPrPaths(
      input({
        changed: ["tools/kore/src/images/x.ts"],
        owners: [
          ...OWNERS,
          { name: "portal", owns: ["tools/kore/src/images/**"] },
        ],
      }),
    );

    expect(report.outside).toEqual([
      { path: "tools/kore/src/images/x.ts", owners: ["images", "portal"] },
    ]);
  });

  it("reports a path no owner claims, with an empty owners list rather than an error", () => {
    const report = auditPrPaths(input({ changed: ["tools/loose.ts"] }));

    expect(report.outside).toEqual([{ path: "tools/loose.ts", owners: [] }]);
  });
});
