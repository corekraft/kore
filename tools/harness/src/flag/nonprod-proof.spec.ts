import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeSection } from "../idea/index.js";
import type { OutcomeRecords } from "./outcome-records.js";
import { nonprodProof } from "./nonprod-proof.js";

vi.mock("../idea/index.js");

const FLAG = "ingress-agentgateway";
const NO_JUDGE = () => undefined;
const ON = vi.fn(() => Promise.resolve(true));
const OFF = vi.fn(() => Promise.resolve(false));

const green = (flag: string, source = "live-run") =>
  `## Outcome\n\n- Result: confirmed\n- Kind: verification\n- Source: ${source}\n- Flag: ${flag}\n- Environment: kore-nonprod`;

const repoOf = (text: string) =>
  ({
    list: vi.fn(async () => [
      { number: "0001", path: "docs/ideas/0001-proof.md" },
    ]),
    source: vi.fn(async () => text),
  }) as unknown as OutcomeRecords;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(outcomeSection).mockImplementation((text) => text);
});

describe("nonprodProof clears a flag from a green live run on nonprod", () => {
  it("does not clear while nonprod-clears-prod is off", async () => {
    const found = await nonprodProof(repoOf(green(FLAG)), FLAG, NO_JUDGE, OFF);
    expect(found.proof).toBeUndefined();
  });

  it.each([FLAG, "public-ingress-example"])(
    "clears a green run for %s once nonprod-clears-prod is on",
    async (flag) => {
      const found = await nonprodProof(repoOf(green(flag)), flag, NO_JUDGE, ON);
      expect(found.proof).toEqual({
        idea: "0001",
        path: "docs/ideas/0001-proof.md",
        source: "nonprod-clearance",
      });
    },
  );

  it("refuses a green run the judge refuses, without asking the flag", async () => {
    const found = await nonprodProof(
      repoOf(green(FLAG)),
      FLAG,
      () => "its lock differs",
      ON,
    );
    expect(found).toEqual({ proof: undefined, refused: ["its lock differs"] });
    expect(ON).not.toHaveBeenCalled();
  });

  it("does not count an owner waiver as a green run on nonprod", async () => {
    const found = await nonprodProof(
      repoOf(green(FLAG, "owner-waiver")),
      FLAG,
      NO_JUDGE,
      ON,
    );
    expect(found.proof).toBeUndefined();
    expect(ON).not.toHaveBeenCalled();
  });
});
