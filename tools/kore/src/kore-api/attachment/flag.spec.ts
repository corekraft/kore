import { expect, test } from "vitest";
import { attachmentEnabled, attachmentFlag } from "./flag.js";

test("reads the attachment flag as kore-api-attachment", () => {
  expect(attachmentFlag).toBe("kore-api-attachment");
});

test("gives false for an environment with no features", () => {
  expect(attachmentEnabled({})).toBe(false);
});

test("gives true for an environment with the attachment feature on", () => {
  expect(attachmentEnabled({ features: { [attachmentFlag]: true } })).toBe(
    true,
  );
});
