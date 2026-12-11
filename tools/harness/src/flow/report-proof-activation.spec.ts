import { describe, expect, it, vi } from "vitest";
import { proofActivationFigures } from "./proof-activation-figures.js";
import { buildReport } from "./report.js";

vi.mock("./proof-activation-figures.js");

const ASOF = new Date(1_000);
const PROOFS = [
  { idea: "12", flag: "export", environment: "vps", at: new Date(400) },
];

describe("buildReport: proof activation", () => {
  it("reads the proofs and the range of the report into the figures, and carries them as proofActivation", () => {
    vi.mocked(proofActivationFigures).mockReturnValue({
      vps: { seconds: 0.6 },
    });
    const since = new Date(100);
    const until = new Date(900);
    const report = buildReport([], {
      asOf: ASOF,
      minCompletedIdeas: 1,
      proofs: PROOFS,
      since,
      until,
    });
    expect(proofActivationFigures).toHaveBeenCalledWith(
      expect.objectContaining({
        events: [],
        proofs: PROOFS,
        asOf: ASOF,
        since,
        until,
      }),
    );
    expect(report.proofActivation).toEqual({ vps: { seconds: 0.6 } });
  });
});
