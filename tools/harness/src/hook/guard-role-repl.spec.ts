import { describe, expect, it } from "vitest";
import { checkRole } from "./guard-role.js";

const WRITE = { code: "await $`echo x > out.txt`" };

describe("a session with no role leaves a REPL call to the other rules", () => {
  it("leaves a REPL call from a session with no role to the other rules", () => {
    expect(checkRole(undefined, "REPL", WRITE, "/repo")).toBeNull();
  });
});
