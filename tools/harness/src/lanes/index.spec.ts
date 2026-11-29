import { describe, expect, it } from "vitest";
import * as lanes from "./index.js";

describe("lanes domain surface", () => {
  it("exposes the planner and nothing of its placement internals", () => {
    expect(Object.keys(lanes).sort()).toEqual(["planSync"]);
  });
});
