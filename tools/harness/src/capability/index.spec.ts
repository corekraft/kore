// The capability domain's public surface: the status run, the evidence source, the repository tree and the decided-by ADR resolver, and nothing else (ADR 0098). The four modules are mocked, so the barrel is the only thing under test.
// ADR: 0193

import { describe, expect, it, vi } from "vitest";
import { capabilityStatus } from "./command.js";
import { decidedByStatuses } from "./adr-statuses.js";
import { evidenceSource } from "./source.js";
import { repositoryTree } from "./tree.js";
import * as capability from "./index.js";

vi.mock("./command.js", () => ({ capabilityStatus: vi.fn() }));
vi.mock("./adr-statuses.js", () => ({ decidedByStatuses: vi.fn() }));
vi.mock("./source.js", () => ({ evidenceSource: vi.fn() }));
vi.mock("./tree.js", () => ({ repositoryTree: vi.fn() }));

describe("capability barrel", () => {
  it("exposes exactly the status run, the evidence source, the repository tree and the decided-by ADR resolver", () => {
    expect(Object.keys(capability).sort()).toEqual([
      "capabilityCheck",
      "capabilityStatus",
      "decidedByStatuses",
      "evidenceSource",
      "repositoryTree",
    ]);
  });

  it("re-exports each function as the module it comes from defines it", () => {
    expect(capability.capabilityStatus).toBe(capabilityStatus);
    expect(capability.decidedByStatuses).toBe(decidedByStatuses);
    expect(capability.evidenceSource).toBe(evidenceSource);
    expect(capability.repositoryTree).toBe(repositoryTree);
  });
});
