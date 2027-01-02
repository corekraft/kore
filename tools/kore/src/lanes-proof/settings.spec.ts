import { expect, test } from "vitest";
import { composeFile } from "./settings.js";

test("the compose file of a checkout is the one under the lanes-proof folder", () => {
  expect(composeFile("/work/kore")).toBe("/work/kore/tools/kore/src/lanes-proof/compose.yaml");
});
