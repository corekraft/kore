import { describe, expect, it } from "vitest";
import { ProductsError } from "./error.js";
import { planProductLabels, type LabelPlanInput } from "./plan.js";
import type { ProductRow } from "./table.js";

const IMAGES: ProductRow = {
  slug: "images",
  kind: "domain",
  name: "Images: supply and trust",
  items: [1565],
};
const FACTORY: ProductRow = {
  slug: "factory",
  kind: "domain",
  name: "Factory delivery loop",
  items: [1988, 2019],
};
const NONE: ProductRow = {
  slug: "none",
  kind: "none",
  name: "No product yet",
  items: [1566],
};
const ROWS: ProductRow[] = [IMAGES, FACTORY, NONE];

/**
 * A plan input over the fixture table, with no open issues, no repository labels and no overrides
 * unless given. A table item that is not open is reported as skipped, so each test names the rows it covers.
 */
function input(overrides: Partial<LabelPlanInput> = {}): LabelPlanInput {
  return {
    rows: ROWS,
    openIssues: [],
    existingLabels: [],
    overrides: new Map(),
    ...overrides,
  };
}

describe("planProductLabels", () => {
  it("adds each open item its row's product label, and creates the label the repository lacks", () => {
    const plan = planProductLabels(
      input({
        rows: [IMAGES],
        openIssues: [{ number: 1565, labels: ["ready-for-agent"] }],
      }),
    );

    expect(plan).toEqual({
      creates: [
        {
          name: "product-images",
          color: "c5def5",
          description: "Product: Images: supply and trust",
        },
      ],
      writes: [
        {
          number: 1565,
          slug: "images",
          add: ["product-images"],
          remove: [],
        },
      ],
      skipped: [],
    });
  });

  it("writes nothing for an item that already carries exactly its label, so a rerun changes nothing", () => {
    const plan = planProductLabels(
      input({
        rows: [IMAGES],
        openIssues: [{ number: 1565, labels: ["product-images"] }],
        existingLabels: ["product-images"],
      }),
    );

    expect(plan).toEqual({ creates: [], writes: [], skipped: [] });
  });

  it("creates a label once, however many items of its row need it", () => {
    const plan = planProductLabels(
      input({
        rows: [FACTORY],
        openIssues: [
          { number: 1988, labels: [] },
          { number: 2019, labels: [] },
        ],
      }),
    );

    expect(plan.creates.map((create) => create.name)).toEqual([
      "product-factory",
    ]);
    expect(plan.writes.map((write) => write.number)).toEqual([1988, 2019]);
  });
});

describe("planProductLabels stale labels and unnamed issues", () => {
  it("replaces a stale product label on a table item, so the item keeps exactly one", () => {
    const plan = planProductLabels(
      input({
        rows: [NONE],
        openIssues: [{ number: 1566, labels: ["product-factory", "bug"] }],
        existingLabels: ["product-none"],
      }),
    );

    expect(plan.writes).toEqual([
      {
        number: 1566,
        slug: "none",
        add: ["product-none"],
        remove: ["product-factory"],
      },
    ]);
    expect(plan.creates).toEqual([]);
  });

  it("leaves the product labels of an open issue the table does not name alone", () => {
    const plan = planProductLabels(
      input({
        rows: [IMAGES],
        openIssues: [
          { number: 1565, labels: ["product-images"] },
          { number: 9999, labels: ["product-factory"] },
        ],
      }),
    );

    expect(plan).toEqual({ creates: [], writes: [], skipped: [] });
  });
});

describe("planProductLabels skips and overrides", () => {
  it("never labels a spec, and says why it skipped one the table named", () => {
    const plan = planProductLabels(
      input({
        rows: [IMAGES],
        openIssues: [{ number: 1565, labels: ["spec"] }],
      }),
    );

    expect(plan).toEqual({
      creates: [],
      writes: [],
      skipped: [
        {
          number: 1565,
          reason: "spec: a specification carries no product label",
        },
      ],
    });
  });

  it("skips a table item that is not open, and says so", () => {
    const plan = planProductLabels(input({ openIssues: [] }));

    expect(plan.skipped).toEqual([
      { number: 1565, reason: "not an open issue" },
      { number: 1566, reason: "not an open issue" },
      { number: 1988, reason: "not an open issue" },
      { number: 2019, reason: "not an open issue" },
    ]);
    expect(plan.writes).toEqual([]);
  });
});

describe("planProductLabels overrides", () => {
  it("lets an override name a different product than the table, and labels with that product", () => {
    const plan = planProductLabels(
      input({
        rows: [IMAGES, { ...FACTORY, items: [] }],
        openIssues: [{ number: 1565, labels: [] }],
        overrides: new Map([[1565, "factory"]]),
      }),
    );

    expect(plan).toEqual({
      creates: [
        {
          name: "product-factory",
          color: "c5def5",
          description: "Product: Factory delivery loop",
        },
      ],
      writes: [
        {
          number: 1565,
          slug: "factory",
          add: ["product-factory"],
          remove: [],
        },
      ],
      skipped: [],
    });
  });

  it("labels an open issue the table does not name when an override names it", () => {
    const plan = planProductLabels(
      input({
        rows: [{ ...IMAGES, items: [] }],
        openIssues: [{ number: 9999, labels: [] }],
        overrides: new Map([[9999, "images"]]),
      }),
    );

    expect(plan.writes).toEqual([
      { number: 9999, slug: "images", add: ["product-images"], remove: [] },
    ]);
  });
});

describe("planProductLabels refusals", () => {
  it("refuses an override that names a slug the table does not have", () => {
    expect(() =>
      planProductLabels(
        input({
          openIssues: [{ number: 1565, labels: [] }],
          overrides: new Map([[1565, "nope"]]),
        }),
      ),
    ).toThrow(
      new ProductsError(
        "--override 1565=nope names no product in the products table; use a slug from the table.",
      ),
    );
  });
});
