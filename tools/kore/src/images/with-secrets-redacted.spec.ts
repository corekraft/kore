import { describe, expect, it } from "vitest";
import { redactKnownSecrets, redactionMarker } from "../runtime/index.js";
import { withSecretsRedacted } from "./registry-auth.js";

describe("withSecretsRedacted", () => {
  it("keeps its secrets out of journaled text while the operation runs", async () => {
    await withSecretsRedacted(["wrk-value"], async () => {
      expect(redactKnownSecrets("pushed wrk-value")).toBe(
        `pushed ${redactionMarker}`,
      );
    });
  });

  it("stops redacting its secrets once the operation has returned", async () => {
    await withSecretsRedacted(["wrk-value"], async () => undefined);
    expect(redactKnownSecrets("pushed wrk-value")).toBe("pushed wrk-value");
  });
});
