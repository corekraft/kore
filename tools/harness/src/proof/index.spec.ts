import { describe, expect, it } from "vitest";
import * as proof from "./index.js";

describe("the proof barrel exposes the render comparison and the rehearsal record", () => {
  it("exports the comparison, the record builder and the error", () => {
    expect(Object.keys(proof).sort()).toEqual([
      "ProofError",
      "buildRehearsalRecord",
      "compareRenders",
    ]);
  });
});
