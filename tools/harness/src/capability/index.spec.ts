// The capability domain's public surface: the status run, the evidence source and the repository tree, and nothing else (ADR 0098). The three modules are mocked, so the barrel is the only thing under test.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { describe, expect, it, vi } from "vitest";
import { capabilityStatus } from "./command.js";
import { evidenceSource } from "./source.js";
import { repositoryTree } from "./tree.js";
import * as capability from "./index.js";

vi.mock("./command.js", () => ({ capabilityStatus: vi.fn() }));
vi.mock("./source.js", () => ({ evidenceSource: vi.fn() }));
vi.mock("./tree.js", () => ({ repositoryTree: vi.fn() }));

describe("capability barrel", () => {
  it("exposes exactly the status run, the evidence source and the repository tree", () => {
    expect(Object.keys(capability).sort()).toEqual([
      "capabilityStatus",
      "evidenceSource",
      "repositoryTree",
    ]);
  });

  it("re-exports each function as the module it comes from defines it", () => {
    expect(capability.capabilityStatus).toBe(capabilityStatus);
    expect(capability.evidenceSource).toBe(evidenceSource);
    expect(capability.repositoryTree).toBe(repositoryTree);
  });
});
