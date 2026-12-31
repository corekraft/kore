import { describe, expect, it, vi } from "vitest";
import * as command from "./command.js";
import * as barrel from "./index.js";

vi.mock("./command.js");

describe("the runner-token barrel", () => {
  it("exposes exactly the runner-token command, and no internal helper", () => {
    expect(Object.keys(barrel).sort()).toEqual(["runnerTokenCommand"]);
  });

  it("re-exports the command the command module defines", () => {
    expect(barrel.runnerTokenCommand).toBe(command.runnerTokenCommand);
  });
});
