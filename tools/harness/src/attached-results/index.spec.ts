import { describe, expect, it } from "vitest";
import * as attachedResults from "./index.js";

describe("the attached-results barrel", () => {
  it("exports the room check, its exit code and the machine ports", () => {
    expect(Object.keys(attachedResults).sort()).toEqual([
      "NO_ROOM_EXIT",
      "checkRoom",
      "judgeRoom",
      "machinePorts",
    ]);
  });
});
