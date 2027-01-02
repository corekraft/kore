import { describe, expect, it } from "vitest";
import * as attachedResults from "./index.js";

describe("the attached-results barrel", () => {
  it("exports the room check, its exit code, the machine ports and the related test run", () => {
    expect(Object.keys(attachedResults).sort()).toEqual([
      "NO_ROOM_EXIT",
      "checkRoom",
      "judgeRoom",
      "machinePorts",
      "runRelatedTests",
    ]);
  });
});
