import { beforeEach, describe, expect, it, vi } from "vitest";
import { readDomainDocuments, type TreeDeps } from "../kb/index.js";
import { knownCapabilities } from "./known.js";

vi.mock("../kb/index.js", () => ({ readDomainDocuments: vi.fn() }));

const capability = (domain: string, id: string) => ({ domain, id });

function treeOf(files: string[]): TreeDeps {
  return { files: () => files, read: () => "" } as unknown as TreeDeps;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("knownCapabilities", () => {
  it("maps each domain with a capability list to the set of its capability slugs", () => {
    vi.mocked(readDomainDocuments).mockReturnValue({
      charters: [],
      problems: [],
      capabilities: [
        capability("factory", "capability-line"),
        capability("factory", "ticket-check"),
        capability("cli", "flag-read"),
      ] as never,
    });
    const known = knownCapabilities(
      treeOf([
        "docs/domains/factory/CAPABILITIES.md",
        "docs/domains/cli/CAPABILITIES.md",
      ]),
    );
    expect(known).toEqual(
      new Map([
        ["factory", new Set(["capability-line", "ticket-check"])],
        ["cli", new Set(["flag-read"])],
      ]),
    );
  });

  it("gives an empty set to a domain whose capability list has no entry", () => {
    vi.mocked(readDomainDocuments).mockReturnValue({
      charters: [],
      problems: [],
      capabilities: [capability("cli", "flag-read")] as never,
    });
    const known = knownCapabilities(
      treeOf([
        "docs/domains/cli/CAPABILITIES.md",
        "docs/domains/knowledge/CAPABILITIES.md",
      ]),
    );
    expect(known.get("knowledge")).toEqual(new Set());
    expect(known.get("cli")).toEqual(new Set(["flag-read"]));
  });

  it("leaves out a domain that has no capability list file", () => {
    vi.mocked(readDomainDocuments).mockReturnValue({
      charters: [],
      problems: [],
      capabilities: [] as never,
    });
    const known = knownCapabilities(
      treeOf(["docs/domains/cli/CHARTER.md", "docs/domains/cli/GLOSSARY.md"]),
    );
    expect(known.size).toBe(0);
  });

  it("reads the tree it is given, so an entry added in that tree is known", () => {
    vi.mocked(readDomainDocuments).mockReturnValue({
      charters: [],
      problems: [],
      capabilities: [capability("cli", "new-slug")] as never,
    });
    const tree = treeOf(["docs/domains/cli/CAPABILITIES.md"]);
    expect(knownCapabilities(tree).get("cli")).toEqual(new Set(["new-slug"]));
    expect(readDomainDocuments).toHaveBeenCalledWith(tree);
  });
});
