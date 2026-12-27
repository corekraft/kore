import { describe, expect, it, vi } from "vitest";
import { capabilityStatus } from "./command.js";
import { decidedByStatuses } from "./adr-statuses.js";
import { knownCapabilities } from "./known.js";
import { evidenceSource } from "./source.js";
import { repositoryTree } from "./tree.js";
import * as capability from "./index.js";

vi.mock("./command.js", () => ({ capabilityStatus: vi.fn() }));
vi.mock("./adr-statuses.js", () => ({ decidedByStatuses: vi.fn() }));
vi.mock("./known.js", () => ({ knownCapabilities: vi.fn() }));
vi.mock("./source.js", () => ({ evidenceSource: vi.fn() }));
vi.mock("./tree.js", () => ({ repositoryTree: vi.fn() }));

describe("capability barrel", () => {
  it("exposes exactly the status run, the evidence source, the repository tree, the decided-by ADR resolver, the known capability slugs and the Capability line check", () => {
    expect(Object.keys(capability).sort()).toEqual([
      "CAPABILITY_LINE_FORMAT",
      "FORMAT_REFUSAL",
      "capabilityCheck",
      "capabilityStatus",
      "checkCapabilityLine",
      "decidedByStatuses",
      "evidenceSource",
      "knownCapabilities",
      "repositoryTree",
    ]);
  });

  it("re-exports each function as the module it comes from defines it", () => {
    expect(capability.capabilityStatus).toBe(capabilityStatus);
    expect(capability.decidedByStatuses).toBe(decidedByStatuses);
    expect(capability.knownCapabilities).toBe(knownCapabilities);
    expect(capability.evidenceSource).toBe(evidenceSource);
    expect(capability.repositoryTree).toBe(repositoryTree);
  });
});
