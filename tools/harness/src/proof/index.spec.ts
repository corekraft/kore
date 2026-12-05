import { describe, expect, it } from "vitest";
import * as proof from "./index.js";

describe("the proof barrel exposes the render comparison, the rehearsal record and the slot order", () => {
  it("exports the comparison, the record builder, the rehearsal, the error and the slot order", () => {
    expect(Object.keys(proof).sort()).toEqual([
      "MAX_BRING_UP",
      "ProofError",
      "buildRehearsalRecord",
      "chainOf",
      "compareRenders",
      "parseDocument",
      "planSlots",
      "readRehearsals",
      "rehearseFlag",
      "slotCandidates",
      "summaryOf",
    ]);
  });
});
