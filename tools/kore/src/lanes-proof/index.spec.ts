import { expect, test } from "vitest";
import * as barrel from "./index.js";

test("the lanes-proof barrel exposes exactly the command", () => {
  expect(Object.keys(barrel)).toEqual(["lanesProofCommand"]);
});
