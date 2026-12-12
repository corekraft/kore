import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeSection } from "../idea/index.js";
import { NONPROD_ENVIRONMENTS } from "./clearance.js";
import type { OutcomeRecords } from "./outcome-records.js";
import { nonprodProof } from "./nonprod-proof.js";
import { confirmedVerification, lines } from "./proof.js";

vi.mock("../idea/index.js");
vi.mock("./proof.js", () => ({
  lines: vi.fn(),
  confirmedVerification: vi.fn(),
}));

const FLAG = "ingress-agentgateway";
const NO_JUDGE = () => undefined;
const ON = vi.fn(() => Promise.resolve(true));
const OFF = vi.fn(() => Promise.resolve(false));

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
  it("does not clear while nonprod-clears-prod is off", async () => {
    const found = await nonprodProof(repoOf(), FLAG, NO_JUDGE, OFF);
    expect(found.proof).toBeUndefined();
  });

  it("reads only the nonprod names for a confirmed verification of the flag", async () => {
    await nonprodProof(repoOf(), FLAG, NO_JUDGE, ON);
    expect(confirmedVerification).toHaveBeenCalledWith(
      new Map([["Source", "live-run"]]),
      FLAG,
      NONPROD_ENVIRONMENTS,
    );
  });

  it.each([FLAG, "public-ingress-example"])(
    "clears a green run for %s once nonprod-clears-prod is on",
    async (flag) => {
      const found = await nonprodProof(repoOf(), flag, NO_JUDGE, ON);
      expect(found.proof).toEqual({
        idea: "0001",
        path: "docs/ideas/0001-proof.md",
        source: "nonprod-clearance",
      });
    },
  );

  it("refuses a green run the judge refuses, without asking the flag", async () => {
    const found = await nonprodProof(
      repoOf(),
      FLAG,
      () => "its lock differs",
      ON,
    );
    expect(found).toEqual({ proof: undefined, refused: ["its lock differs"] });
    expect(ON).not.toHaveBeenCalled();
  });

  it("does not count an owner waiver as a green run on nonprod", async () => {
    vi.mocked(lines).mockReturnValue(new Map([["Source", "owner-waiver"]]));
    const found = await nonprodProof(repoOf(), FLAG, NO_JUDGE, ON);
    expect(found.proof).toBeUndefined();
    expect(ON).not.toHaveBeenCalled();
  });
});
