import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeSection } from "../idea/index.js";
import { fakeRepository } from "./flag-support.js";
import { clearanceProof } from "./proof.js";

vi.mock("../idea/index.js");

const FLAG = "ingress-agentgateway";
const CLEARED_IN = "managed-example";
const ON = () => Promise.resolve(true);
const OFF = () => Promise.resolve(false);

const CLEARANCE: Record<string, string> = {
  Result: "confirmed",
  Kind: "verification",
  Source: "release-gate-clearance",
  Flag: FLAG,
  Environment: "local",
};

const recorded = (change: Record<string, string> = {}) =>
  repoWith(
    [
      "## Outcome",
      "",
      ...Object.entries({ ...CLEARANCE, ...change }).map(
        ([key, value]) => `- ${key}: ${value}`,
      ),
    ].join("\n"),
  );

function repoWith(body: string) {
  return fakeRepository([
    { number: "0001", path: "docs/ideas/0001-proof.md", text: body },
  ]);
}

beforeEach(() => {
  vi.mocked(outcomeSection).mockImplementation((text) =>
    text === "" ? undefined : text,
  );
});

describe("clearanceProof", () => {
  it("returns the idea whose confirmed local clearance of the flag is recorded, when accepted", async () => {
    expect(await clearanceProof(recorded(), FLAG, CLEARED_IN, ON)).toEqual({
      idea: "0001",
      path: "docs/ideas/0001-proof.md",
      source: "release-gate-clearance",
    });
  });

  it.each([
    ["a refuted result", { Result: "refuted" }],
    ["another flag", { Flag: "other-flag" }],
    ["a non-local environment", { Environment: CLEARED_IN }],
  ])("does not count a clearance with %s", async (_, change) => {
    expect(
      await clearanceProof(recorded(change), FLAG, CLEARED_IN, ON),
    ).toBeUndefined();
  });

  it("never counts a clearance for the local environment, which needs its own live run", async () => {
    expect(await clearanceProof(recorded(), FLAG, "local", ON)).toBeUndefined();
  });

  it("does not count a clearance while the flag is off, and reads the flag only once one is on record", async () => {
    const accepted = vi.fn(OFF);
    expect(
      await clearanceProof(recorded(), FLAG, CLEARED_IN, accepted),
    ).toBeUndefined();
    expect(accepted).toHaveBeenCalledOnce();
    expect(
      await clearanceProof(
        recorded({ Result: "refuted" }),
        FLAG,
        CLEARED_IN,
        accepted,
      ),
    ).toBeUndefined();
    expect(accepted).toHaveBeenCalledOnce();
  });
});
