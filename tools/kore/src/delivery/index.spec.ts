import { expect, test } from "vitest";
import * as delivery from "./index.js";

test("the delivery barrel exposes exactly the eval entry, the git source of an app and the image plan", () => {
  expect(Object.keys(delivery).sort()).toEqual([
    "evaluateApp",
    "gitAppSource",
    "planAppImages",
  ]);
});
