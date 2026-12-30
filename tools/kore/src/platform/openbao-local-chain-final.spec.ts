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

  test("recognises a made-up login refusal that a new start gets again", () => {
    expect(
      isFinalFailure(
        "kore-workers/acme/made-up-payments: refused: the login as made-up-payments returned status 403. A new start gets the same refusal until the made-up-role stack is fixed.",
      ),
    ).toBe(true);
  });

  test("recognises a 403 on a value from elsewhere in a kept store, which the way back does not remove", () => {
    expect(
      isFinalFailure(
        "kore-workers/acme/made-up-payments: refused: status 403. This store holds a value that the chain did not write. The way back does not remove it. Ask the lead.",
      ),
    ).toBe(true);
  });

  test("does not count a made-up write refusal, which the way back and a new start answer", () => {
    expect(
      isFinalFailure(
        "kore-workers/acme/made-up-payments: refused: status 403. The record of this chain run does not show this path as written. Run mise run secrets-local-chain-way-back, then start the chain new.",
      ),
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
