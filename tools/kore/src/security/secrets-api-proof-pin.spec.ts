import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";
import { expect, test } from "vitest";
import { openBaoImage } from "./secrets-api-proof.js";

const catalog = readFileSync(
  new URL("../../../../infra/catalog/versions.yaml", import.meta.url),
  "utf8",
);

test("the OpenBao image of the proof is the images.openbao pin in the catalog", () => {
  const pins = (
    parseDocument(catalog).toJS() as { images: Record<string, string> }
  ).images;
  expect(
    openBaoImage,
    "openBaoImage in secrets-api-proof.ts differs from images.openbao in infra/catalog/versions.yaml. Set openBaoImage to the catalog pin, then run the proof again.",
  ).toBe(pins.openbao);
});
