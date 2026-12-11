import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProofStart } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { reportProofsOf } from "./flow-report-proofs.js";

vi.mock("./flow-constraint-proofs.js");

const context: CommandContext = contextWith({});
const PROOF: ProofStart = {
  idea: "12",
  flag: "export",
  environment: "vps",
  at: new Date("2026-11-03T00:00:00Z"),
};

beforeEach(() => {
  vi.mocked(verificationProofs).mockResolvedValue([PROOF]);
});

describe("reportProofsOf: the proofs the flow report reads for proof activation", () => {
  it("gives the proofs the flag domain verifies, as the flow constraint reads them", async () => {
    expect(await reportProofsOf(context)).toEqual([PROOF]);
    expect(verificationProofs).toHaveBeenCalledWith(context);
  });

  it("gives no proofs when the flag domain names an error, so the report still builds without them", async () => {
    vi.mocked(verificationProofs).mockResolvedValue({
      error: "Cannot read the release chart lock lock.json.",
    });
    expect(await reportProofsOf(context)).toEqual([]);
  });
});
