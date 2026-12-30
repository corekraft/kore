import { expect, test } from "vitest";
import { sealKeyIdPort } from "./secrets-seal-key-id.js";

test("reads the seal key id that the release names in SECRETS_API_SEAL_KEY_ID", async () => {
  const port = sealKeyIdPort({
    SECRETS_API_SEAL_KEY_ID: "made-up-nonprod-static-seal-1",
  });
  expect(await port.read()).toBe("made-up-nonprod-static-seal-1");
});

test.each([
  ["not set", {}],
  ["empty", { SECRETS_API_SEAL_KEY_ID: "" }],
])(
  "counts a seal key id that is %s as missing, so no key id is read",
  async (_name, variables) => {
    expect(await sealKeyIdPort(variables).read()).toBeUndefined();
  },
);
