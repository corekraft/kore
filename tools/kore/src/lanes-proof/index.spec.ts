import { expect, test } from "vitest";
import * as lanesProof from "./index.js";
import { lanesProofCommand } from "./up.js";

test("the lanes-proof barrel exposes exactly the command", () => {
  expect(Object.keys(lanesProof)).toEqual(["lanesProofCommand"]);
  expect(lanesProof.lanesProofCommand).toBe(lanesProofCommand);
});
