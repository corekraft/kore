import { describe, expect, test } from "vitest";
import { parseProofArgs } from "./openbao-local-login-args.js";

describe("parseProofArgs", () => {
  test("reads the plan only when no flag is given", () => {
    expect(parseProofArgs([])).toEqual({ apply: false });
  });

  test("applies the stack when --apply is given", () => {
    expect(parseProofArgs(["--apply"])).toEqual({ apply: true });
  });

  test("refuses a flag it does not take and names the one flag it takes", () => {
    expect(() => parseProofArgs(["--dry-run"])).toThrow(
      "No flag named --dry-run. The proof takes one flag: --apply, which applies the openbao-vault stack after its plan is read.",
    );
  });
});
