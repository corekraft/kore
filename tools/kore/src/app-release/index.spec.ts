import { expect, test } from "vitest";
import * as appRelease from "./index.js";

test("the app-release barrel exposes exactly the bump checklist gate and its flag name", () => {
  expect(Object.keys(appRelease).sort()).toEqual([
    "bumpChecklistFlag",
    "gateBumpChecklist",
  ]);
});
