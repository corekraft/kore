import { describe, expect, it } from "vitest";
import { withKnownSecrets, redactKnownSecrets } from "./known-secrets.js";
import { redactionMarker } from "./runner.js";

describe("redactKnownSecrets", () => {
  it("replaces a secret value that a running operation registered, in any text", async () => {
    await withKnownSecrets(["s3cret-value"], async () => {
      expect(redactKnownSecrets("login s3cret-value ok")).toBe(
        `login ${redactionMarker} ok`,
      );
    });
  });

  it("replaces the JSON-escaped form of a secret that holds a quote", async () => {
    await withKnownSecrets(['pa"ss'], async () => {
      expect(redactKnownSecrets(JSON.stringify({ value: 'pa"ss' }))).toBe(
        `{"value":"${redactionMarker}"}`,
      );
    });
  });

  it("leaves text alone once the operation that registered the value has returned", async () => {
    await withKnownSecrets(["s3cret-value"], async () => undefined);
    expect(redactKnownSecrets("login s3cret-value")).toBe("login s3cret-value");
  });

  it("keeps redacting a value while an overlapping operation still holds it", async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const first = withKnownSecrets(["s3cret-value"], () => held);
    await withKnownSecrets(["s3cret-value"], async () => undefined);
    expect(redactKnownSecrets("s3cret-value")).toBe(redactionMarker);
    release();
    await first;
    expect(redactKnownSecrets("s3cret-value")).toBe("s3cret-value");
  });

  it("ignores an empty secret, which would otherwise match every position", async () => {
    await withKnownSecrets([""], async () => {
      expect(redactKnownSecrets("unchanged")).toBe("unchanged");
    });
  });
});
