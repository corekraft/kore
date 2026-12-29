import { describe, expect, test } from "vitest";
import { parseProofArgs } from "./openbao-local-login-args.js";

describe("parseProofArgs", () => {
  test("prints the plan and applies nothing when no flag is given", () => {
    expect(parseProofArgs([])).toEqual({ apply: false });
  });

  test("applies the stack when --apply is given", () => {
    expect(parseProofArgs(["--apply"])).toEqual({ apply: true });
  });

  test("refuses a flag it does not take and names the one it takes", () => {
    expect(() => parseProofArgs(["--dry-run"])).toThrow(
      /No flag named --dry-run\. The proof takes --apply, /,
    );
  });

  test("refuses --remove, which the proof does not take", () => {
    expect(() => parseProofArgs(["--remove"])).toThrow(
      "No flag named --remove.",
    );
  });
});
