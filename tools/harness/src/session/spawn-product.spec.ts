import { beforeEach, describe, expect, it, vi } from "vitest";
import { repositoryTree } from "../capability/index.js";
import { readDomainDocuments, type DomainDocuments } from "../kb/index.js";
import type { CliDeps } from "../runtime/index.js";
import { issueLabels } from "./spawn-labels.js";
import {
  ON_DEMAND_ROLES,
  productBriefFor,
  productBriefOf,
} from "./spawn-product.js";

// The label read, the tree and the domain documents are mocked (ADR 0098): this spec checks which product the
// spawn names and which of its files the brief gets, not what those units answer.
vi.mock("./spawn-labels.js");
vi.mock("../capability/index.js");
vi.mock("../kb/index.js");

const deps = {
  runner: { run: vi.fn() },
  fs: { readFile: vi.fn() },
} as unknown as Pick<CliDeps, "runner" | "fs">;

const MAIN = "/main";
const IDEA = "#338";

/** A repository tree whose tracked files are the ones given; no document text is needed to name a file. */
function tree(files: string[]) {
  return { files: () => files, read: () => null };
}

/** The domain documents the kb reader returns, as far as the product section reads them. */
function documents(
  charters: { file: string; domain: string }[],
  capabilities: { file: string; domain: string }[],
): DomainDocuments {
  return {
    charters: charters.map((charter) => ({ ...charter, owns: [] })),
    capabilities: capabilities as unknown as DomainDocuments["capabilities"],
    problems: [],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(issueLabels).mockResolvedValue(["product-backup", "bug"]);
  vi.mocked(repositoryTree).mockResolvedValue(
    tree([
      "docs/domains/backup/CAPABILITIES.md",
      "docs/domains/backup/CHARTER.md",
      "docs/domains/backup/GLOSSARY.md",
      "docs/domains/cli/CHARTER.md",
    ]),
  );
  vi.mocked(readDomainDocuments).mockReturnValue(
    documents(
      [
        { file: "docs/domains/backup/CHARTER.md", domain: "backup" },
        { file: "docs/domains/cli/CHARTER.md", domain: "cli" },
      ],
      [{ file: "docs/domains/backup/CAPABILITIES.md", domain: "backup" }],
    ),
  );
});

describe("productBriefOf: the product an item carries", () => {
  it("names the product's charter, capabilities and glossary, and no other domain's", async () => {
    expect(await productBriefOf(deps, MAIN, IDEA)).toEqual({
      kind: "documents",
      product: "backup",
      files: [
        "docs/domains/backup/CAPABILITIES.md",
        "docs/domains/backup/CHARTER.md",
        "docs/domains/backup/GLOSSARY.md",
      ],
    });
    expect(issueLabels).toHaveBeenCalledWith(deps.runner, MAIN, IDEA);
  });

  it("leaves out the glossary when the product's folder has none", async () => {
    vi.mocked(repositoryTree).mockResolvedValue(
      tree(["docs/domains/backup/CHARTER.md"]),
    );
    const brief = await productBriefOf(deps, MAIN, IDEA);
    expect(brief).toMatchObject({
      kind: "documents",
      files: [
        "docs/domains/backup/CAPABILITIES.md",
        "docs/domains/backup/CHARTER.md",
      ],
    });
    expect(brief).not.toMatchObject({
      files: expect.arrayContaining(["docs/domains/backup/GLOSSARY.md"]),
    });
  });

  it("names no document when the item has no product label", async () => {
    vi.mocked(issueLabels).mockResolvedValue(["bug", "plan18-graph"]);
    expect(await productBriefOf(deps, MAIN, IDEA)).toBeUndefined();
  });

  it("names no document for a product with no folder, such as a cross-domain product", async () => {
    vi.mocked(issueLabels).mockResolvedValue(["product-none"]);
    expect(await productBriefOf(deps, MAIN, IDEA)).toBeUndefined();
  });

  it("says the labels could not be read, and reads no tree", async () => {
    vi.mocked(issueLabels).mockResolvedValue(undefined);
    expect(await productBriefOf(deps, MAIN, IDEA)).toEqual({ kind: "unread" });
    expect(repositoryTree).not.toHaveBeenCalled();
  });
});

describe("productBriefFor: which spawns look up a product", () => {
  it("looks up the product of an on-demand role's idea", async () => {
    expect(await productBriefFor(deps, MAIN, "judge", IDEA)).toMatchObject({
      kind: "documents",
      product: "backup",
    });
    expect(issueLabels).toHaveBeenCalledWith(deps.runner, MAIN, IDEA);
  });

  it("looks up no product for a role that is not on demand, reading nothing", async () => {
    expect(await productBriefFor(deps, MAIN, "reader", IDEA)).toBeUndefined();
    expect(issueLabels).not.toHaveBeenCalled();
    expect(repositoryTree).not.toHaveBeenCalled();
  });

  it("looks up no product for a spawn that names no idea", async () => {
    expect(
      await productBriefFor(deps, MAIN, "judge", undefined),
    ).toBeUndefined();
    expect(issueLabels).not.toHaveBeenCalled();
  });
});

describe("ON_DEMAND_ROLES: the roles a product item spawns on demand", () => {
  it("is the researcher, challenger and judge, and no pushing role", () => {
    expect([...ON_DEMAND_ROLES].sort()).toEqual([
      "challenger",
      "judge",
      "researcher",
    ]);
    expect(ON_DEMAND_ROLES.has("writer")).toBe(false);
    expect(ON_DEMAND_ROLES.has("reader")).toBe(false);
  });
});
