import { expect, test } from "vitest";
import * as barrel from "./index.js";
test("the lanes-proof barrel exposes exactly the commands", () => {
  expect(Object.keys(barrel)).toEqual([
    "lanesProofCommand",
    "lanesProofRecordCommand",
  ]);
});
