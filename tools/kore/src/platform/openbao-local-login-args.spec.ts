import { describe, expect, test } from "vitest";
import { parseProofArgs } from "./openbao-local-login-args.js";

describe("parseProofArgs", () => {
  test("reads the plan and keeps the objects of the proof when no flag is given", () => {
    expect(parseProofArgs([])).toEqual({ apply: false, remove: false });
  });

  test("applies the stack when --apply is given", () => {
    expect(parseProofArgs(["--apply"])).toEqual({ apply: true, remove: false });
  });

  test("removes the objects of the proof only when --remove is given", () => {
    expect(parseProofArgs(["--remove"])).toEqual({
      apply: false,
      remove: true,
    });
  });

  test("refuses a flag it does not take and names the two flags it takes", () => {
    expect(() => parseProofArgs(["--dry-run"])).toThrow(
      /No flag named --dry-run\. The proof takes --apply, .*and --remove, /,
    );
  });

  test("says that only a person runs --remove", () => {
    expect(() => parseProofArgs(["--dry-run"])).toThrow(
      "Only a person runs --remove.",
    );
  });
});
