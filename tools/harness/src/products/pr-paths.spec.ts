import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchesGlob } from "node:path";
import {
  auditPrPaths,
  linkedIssueOf,
  ownersFrom,
  ownersOf,
  productLabelOf,
  type Owner,
  type PrPathsInput,
} from "./pr-paths.js";
import type { ProductRow } from "./table.js";

vi.mock("node:path", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:path")>()),
  matchesGlob: vi.fn(),
}));

/** A fake of node's matchesGlob: a `dir/**` glob matches files under dir, any other glob matches only itself. */
function fakeGlob(path: string, glob: string): boolean {
  if (glob.endsWith("/**")) {
    return path.startsWith(glob.slice(0, -2));
  }
  return path === glob;
}

const ROWS: ProductRow[] = [
  { slug: "factory", kind: "domain", name: "Factory", items: [] },
  { slug: "images", kind: "domain", name: "Images", items: [1565] },
  { slug: "ship-an-app", kind: "cross-domain", name: "Ship an app", items: [] },
  { slug: "none", kind: "none", name: "No product yet", items: [1566] },
];

const OWNERS: Owner[] = [
  {
    name: "factory",
    owns: ["docs/domains/factory/**", "tools/kore/src/factory/**"],
  },
  {
    name: "images",
    owns: ["docs/domains/images/**", "tools/kore/src/images/**"],
  },
  { name: "platform", owns: ["AGENTS.md"] },
  {
    name: "ship-an-app",
    owns: ["tools/kore/integration/contracts/ship-an-app/**"],
  },
];

/** The audit's input for PR #12 over the fixture table, with the given fields replaced. */
function input(overrides: Partial<PrPathsInput> = {}): PrPathsInput {
  return {
    pr: 12,
    issue: { number: 34, labels: ["product-factory"] },
    changed: [],
    rows: ROWS,
    owners: OWNERS,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(matchesGlob).mockImplementation(fakeGlob);
});

describe("linkedIssueOf", () => {
  it("reads the number of the issue a body names with Refs", () => {
    expect(
      linkedIssueOf("Refs #2286\nSafety pattern: no-behaviour-change"),
    ).toBe(2286);
  });

  it("reads a Closes line the same way, since pr open --closes writes one", () => {
    expect(linkedIssueOf("Closes #12\n")).toBe(12);
  });

  it("takes the first issue a body names when it names more than one", () => {
    expect(linkedIssueOf("Refs #5\nRefs #6")).toBe(5);
  });

  it("returns undefined when the body names no issue", () => {
    expect(linkedIssueOf("a summary with no link")).toBeUndefined();
  });
});

describe("productLabelOf", () => {
  it("reports an issue with no product label as unlabelled", () => {
    expect(productLabelOf(["bug", "shape:impl"])).toEqual({
      status: "unlabelled",
    });
  });

  it("reports every product label an issue carries, when it carries more than one", () => {
    expect(
      productLabelOf(["product-images", "product-factory", "bug"]),
    ).toEqual({
      status: "several",
      labels: ["product-images", "product-factory"],
    });
  });

  it("reads the slug of an issue's one product label", () => {
    expect(productLabelOf(["bug", "product-images"])).toEqual({
      status: "one",
      slug: "images",
    });
  });
});

describe("ownersFrom", () => {
  it("names each charter's domain and each cross-domain product, with the globs they own", () => {
    const owners = ownersFrom(
      [
        {
          file: "docs/domains/images/CHARTER.md",
          domain: "images",
          owns: ["tools/kore/src/images/**"],
        },
        {
          file: "docs/domains/context-map.md",
          domain: "platform",
          owns: ["AGENTS.md"],
        },
      ],
      [
        {
          slug: "ship-an-app",
          owns: ["tools/kore/integration/contracts/ship-an-app/**"],
        },
      ],
    );

    expect(owners).toEqual([
      { name: "images", owns: ["tools/kore/src/images/**"] },
      { name: "platform", owns: ["AGENTS.md"] },
      {
        name: "ship-an-app",
        owns: ["tools/kore/integration/contracts/ship-an-app/**"],
      },
    ]);
  });
});

describe("ownersOf", () => {
  it("names every owner whose globs match the path, in the order the owners are given", () => {
    const owners: Owner[] = [
      { name: "images", owns: ["tools/kore/src/images/**"] },
      { name: "factory", owns: ["tools/kore/src/factory/**"] },
      { name: "platform", owns: ["tools/kore/src/images/x.ts"] },
    ];

    expect(ownersOf("tools/kore/src/images/x.ts", owners)).toEqual([
      "images",
      "platform",
    ]);
  });

  it("names no owner for a path that none of them owns", () => {
    expect(ownersOf("tools/loose.ts", OWNERS)).toEqual([]);
  });

  it("asks node's matchesGlob about each owner's glob, not about the owner's name", () => {
    ownersOf("AGENTS.md", [{ name: "platform", owns: ["AGENTS.md"] }]);

    expect(matchesGlob).toHaveBeenCalledWith("AGENTS.md", "AGENTS.md");
  });
});

describe("auditPrPaths, when no paths can be checked", () => {
  it("reports a pull request whose body links no issue as not audited, with the fix, not as an error", () => {
    expect(
      auditPrPaths(input({ issue: undefined, changed: ["AGENTS.md"] })),
    ).toEqual({
      pr: 12,
      checked: 0,
      outside: [],
      reason:
        "the body links no issue: add a Refs #<n> line that names the issue, then rerun",
    });
  });

  it("reports a linked issue with no product label as unlabelled, not as an error", () => {
    expect(
      auditPrPaths(input({ issue: { number: 34, labels: ["bug"] } })),
    ).toEqual({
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
          issue: { number: 34, labels: ["product-images", "product-factory"] },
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
});

describe("auditPrPaths, product labels it cannot check against", () => {
  it("reports product-none as owning no paths, so nothing is checked against it", () => {
    expect(
      auditPrPaths(input({ issue: { number: 34, labels: ["product-none"] } })),
    ).toEqual({
      pr: 12,
      issue: 34,
      checked: 0,
      outside: [],
      reason:
        "issue #34 carries product-none, which owns no paths, so no path can be checked against it; give the issue its product",
    });
  });

  it("reports a product label whose slug the products table does not list, with the fix", () => {
    expect(
      auditPrPaths(input({ issue: { number: 34, labels: ["product-nope"] } })),
    ).toEqual({
      pr: 12,
      issue: 34,
      checked: 0,
      outside: [],
      reason:
        "product-nope names no product in the products table; use a slug from the table",
    });
  });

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
        issue: { number: 34, labels: ["product-ship-an-app"] },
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
