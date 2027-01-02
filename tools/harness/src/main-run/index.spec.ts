import { describe, expect, it } from "vitest";
import { MAIN_GROUP_RUN_FLAG, mainGroupRunOn } from "./index.js";

describe("the main-run barrel", () => {
  it("gives the main-group-run flag name and its reader", () => {
    expect(MAIN_GROUP_RUN_FLAG).toBe("main-group-run");
    expect(typeof mainGroupRunOn).toBe("function");
  });
});
