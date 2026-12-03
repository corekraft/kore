import { describe, expect, it, vi } from "vitest";
import { IdeaError } from "../idea/index.js";
import {
  PROVENANCE_FLAG,
  proofProvenance,
  wiringValue,
  type ProvenancePorts,
} from "./provenance.js";
import { outcome } from "./outcome-support.js";

const BUILD = "a".repeat(40);
const WIRING = `proof-provenance on; features sha256:${"b".repeat(64)}`;
const FLAG_PROOF = outcome({
  kind: "verification",
  source: "live-run",
  flag: { name: "ingress-agentgateway", environment: "local" },
});

function fakePorts(
  overrides: Partial<{ enabled: boolean }> = {},
): ProvenancePorts & {
  enabled: ReturnType<typeof vi.fn>;
  build: ReturnType<typeof vi.fn>;
  wiring: ReturnType<typeof vi.fn>;
} {
  return {
    enabled: vi.fn(() => Promise.resolve(overrides.enabled ?? true)),
    build: vi.fn(() => Promise.resolve(BUILD)),
    wiring: vi.fn(() => Promise.resolve(WIRING)),
  };
}

describe("proofProvenance with the flag off", () => {
  it("records nothing and reads no build or wiring", async () => {
    const ports = fakePorts({ enabled: false });
    expect(await proofProvenance(ports, FLAG_PROOF, undefined)).toBeUndefined();
    expect(ports.build).not.toHaveBeenCalled();
    expect(ports.wiring).not.toHaveBeenCalled();
  });

  it("refuses --path, since the record would not keep it", async () => {
    const ports = fakePorts({ enabled: false });
    await expect(
      proofProvenance(ports, FLAG_PROOF, "flagged_export"),
    ).rejects.toThrow(IdeaError);
    await expect(
      proofProvenance(ports, FLAG_PROOF, "flagged_export"),
    ).rejects.toThrow(/proof-provenance/);
    expect(ports.build).not.toHaveBeenCalled();
  });
});

describe("proofProvenance for an outcome that is not a flag live run", () => {
  it("records nothing for an owner waiver, which ran no build", async () => {
    const ports = fakePorts();
    const waiver = outcome({
      kind: "verification",
      source: "owner-waiver",
      flag: { name: "ingress-agentgateway", environment: "local" },
    });
    expect(await proofProvenance(ports, waiver, undefined)).toBeUndefined();
    expect(ports.build).not.toHaveBeenCalled();
  });

  it("refuses --path on an outcome that exercised no flagged path", async () => {
    const ports = fakePorts();
    await expect(
      proofProvenance(ports, outcome(), "flagged_export"),
    ).rejects.toThrow(/live flag proof/);
  });
});

describe("proofProvenance for a flag live run", () => {
  it("refuses a proof with no --path, since the flagged path is what it proves", async () => {
    const ports = fakePorts();
    await expect(proofProvenance(ports, FLAG_PROOF, undefined)).rejects.toThrow(
      /Missing --path/,
    );
    await expect(proofProvenance(ports, FLAG_PROOF, "   ")).rejects.toThrow(
      /Missing --path/,
    );
    expect(ports.build).not.toHaveBeenCalled();
  });

  it("refuses a --path that holds an HTML comment, which could forge a marker", async () => {
    const ports = fakePorts();
    await expect(
      proofProvenance(ports, FLAG_PROOF, "flagged <!-- x -->"),
    ).rejects.toThrow(/HTML comment/);
  });

  it("returns the build, the wiring and the path with its whitespace collapsed", async () => {
    const ports = fakePorts();
    expect(
      await proofProvenance(ports, FLAG_PROOF, "  flagged_export\n  handler "),
    ).toEqual({
      build: BUILD,
      wiring: WIRING,
      path: "flagged_export handler",
    });
  });

  it("reads the wiring of the environment the proof names, for the flag it proves", async () => {
    const ports = fakePorts();
    await proofProvenance(ports, FLAG_PROOF, "flagged_export");
    expect(ports.wiring).toHaveBeenCalledWith("ingress-agentgateway", "local");
  });

  it("stops and refuses when the build cannot be read, and records no wiring", async () => {
    const ports = fakePorts();
    ports.build.mockRejectedValueOnce(new IdeaError("uncommitted changes"));
    await expect(
      proofProvenance(ports, FLAG_PROOF, "flagged_export"),
    ).rejects.toThrow("uncommitted changes");
    expect(ports.wiring).not.toHaveBeenCalled();
  });
});

describe("wiringValue", () => {
  it("names the flag's state and the digest of the features it was read with", () => {
    expect(wiringValue("proof-provenance", true, "sha256:abc")).toBe(
      "proof-provenance on; features sha256:abc",
    );
    expect(wiringValue("proof-provenance", false, "sha256:abc")).toBe(
      "proof-provenance off; features sha256:abc",
    );
  });

  it("names the flag that gates this feature in the local overlay", () => {
    expect(PROVENANCE_FLAG).toBe("proof-provenance");
  });
});
