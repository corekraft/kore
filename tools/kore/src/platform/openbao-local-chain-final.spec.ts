import { describe, expect, test } from "vitest";
import { isFinalFailure, noNewStartLine } from "./openbao-local-chain-final.js";

describe("isFinalFailure", () => {
  test("recognises the bootstrap policy that ended after 8 hours", () => {
    expect(
      isFinalFailure(
        "The bootstrap policy has ended, 8 hours after the setup. The setup works.",
      ),
    ).toBe(true);
  });

  test("recognises an old token that still works after the login is disabled", () => {
    expect(
      isFinalFailure(
        "The old token still works after the disable, so the disable did not revoke it.",
      ),
    ).toBe(true);
  });

  test("recognises a second login that still works after the mount was disabled", () => {
    expect(
      isFinalFailure(
        "The second login still works after the mount was disabled, so the mount still exists.",
      ),
    ).toBe(true);
  });

  test("recognises a 403 on the bootstrap login while the ordinary login fails", () => {
    expect(
      isFinalFailure(
        "The bootstrap login gets 403, and the ordinary login as the role kore-credential-provider fails: denied.",
      ),
    ).toBe(true);
  });

  test("does not count a 403 that an ordinary login that works explains", () => {
    expect(
      isFinalFailure(
        "The bootstrap login gets 403. An earlier run may have removed the mount. The ordinary login as the role kore-credential-provider works.",
      ),
    ).toBe(false);
  });

  test("does not count a paused close", () => {
    expect(
      isFinalFailure("close removed nothing. The mount bootstrap stays."),
    ).toBe(false);
  });
});

describe("noNewStartLine", () => {
  test("says that no new start is possible and gives the failure", () => {
    const line = noNewStartLine("The bootstrap policy has ended.");

    expect(line.startsWith("No new start is possible.")).toBe(true);
    expect(line).toContain("The bootstrap policy has ended.");
  });
});
