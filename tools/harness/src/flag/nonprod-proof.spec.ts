import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeSection } from "../idea/index.js";
import type { OutcomeRecords } from "./outcome-records.js";
import { nonprodProof } from "./nonprod-proof.js";
import { lines, confirmedVerification } from "./proof.js";

vi.mock("../idea/index.js");
vi.mock("./proof.js", () => ({
  lines: vi.fn(),
  confirmedVerification: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const NO_JUDGE = () => undefined;

const repoOf = () =>
  ({
    list: vi.fn(async () => [
      { number: "0001", path: "docs/ideas/0001-proof.md" },
    ]),
    source: vi.fn(async () => "## Outcome"),
  }) as unknown as OutcomeRecords;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(outcomeSection).mockReturnValue("## Outcome");
  vi.mocked(lines).mockReturnValue(new Map([["Source", "live-run"]]));
  vi.mocked(confirmedVerification).mockReturnValue(true);
});

describe("nonprodProof clears a flag from a green live run on nonprod", () => {
  it.each([FLAG, "public-ingress-example"])(
    "clears a green run on nonprod for %s",
    async (flag) => {
      const found = await nonprodProof(repoOf(), flag, NO_JUDGE);
      expect(found.proof).toEqual({
        idea: "0001",
        path: "docs/ideas/0001-proof.md",
        source: "nonprod-clearance",
      });
    },
  );

  it("refuses a green run the judge refuses, and clears nothing", async () => {
    const found = await nonprodProof(repoOf(), FLAG, () => "its lock differs");
    expect(found).toEqual({ proof: undefined, refused: ["its lock differs"] });
  });

  it("does not count an owner waiver as a green run on nonprod", async () => {
    vi.mocked(lines).mockReturnValue(new Map([["Source", "owner-waiver"]]));
    const found = await nonprodProof(repoOf(), FLAG, NO_JUDGE);
    expect(found.proof).toBeUndefined();
  });
});
