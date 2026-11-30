import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchesGlob } from "node:path";
import { fakeGlob, OWNERS } from "./pr-paths.fixtures.js";
import {
  linkedIssuesOf,
  ownersFrom,
  ownersOf,
  productLabelOf,
  type Owner,
} from "./pr-paths.js";

vi.mock("node:path", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:path")>()),
  matchesGlob: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(matchesGlob).mockImplementation(fakeGlob);
});

describe("linkedIssuesOf", () => {
  it("reads the number of the issue a body links with a Refs line at the start of a line", () => {
    expect(
      linkedIssuesOf("Refs #2286\nSafety pattern: no-behaviour-change"),
    ).toEqual([2286]);
  });

  it("reads a Closes line and a Fixes line the same way, since pr open --closes writes one and lanes reads Fixes", () => {
    expect(linkedIssuesOf("Closes #12\n")).toEqual([12]);
    expect(linkedIssuesOf("Fixes #13\n")).toEqual([13]);
  });

  it("does not read a Refs quoted in the body's text, so a quote in Evidence names no issue", () => {
    expect(
      linkedIssuesOf(
        "## Evidence\n\n> Refs #9\n\nthe trailer is `Refs #8`\n\nRefs #2286\n",
      ),
    ).toEqual([2286]);
  });

  it("names no issue from a Refs that is not at the start of its line", () => {
    expect(linkedIssuesOf("see Refs #9 below\n  Refs #8\n")).toEqual([]);
  });

  it("names each distinct issue once, in the order the body first names it", () => {
    expect(linkedIssuesOf("Refs #5\nCloses #6\nRefs #5\n")).toEqual([5, 6]);
  });

  it("returns an empty list when the body names no issue", () => {
    expect(linkedIssuesOf("a summary with no link")).toEqual([]);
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
