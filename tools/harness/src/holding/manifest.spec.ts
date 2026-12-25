import { describe, expect, it } from "vitest";
import { HoldingError, parseManifest } from "./manifest.js";

const BASE = "a".repeat(40);
const DIGEST = "b".repeat(64);
const written = { path: "src/a.ts", mode: "100644", sha256: DIGEST };
const deleted = { path: "gone", deleted: true };
const manifest = (files: unknown[], more: object = {}) =>
  JSON.stringify({ ticket: 7, base: BASE, files, ...more });

describe("parseManifest", () => {
  it("reads the ticket, the base commit and each written or deleted file", () => {
    expect(
      parseManifest(manifest([written, deleted], { namedToReader: [] })),
    ).toEqual({ ticket: 7, base: BASE, files: [written, deleted] });
  });

  it.each([
    "/etc/passwd",
    "../out",
    "a/../../out",
    "a//b",
    "./a",
    "",
    ".git/config",
    "a/.GiT/hooks",
    "a\nb",
  ])("refuses the path %j, which is not inside the tree", (path) => {
    expect(() => parseManifest(manifest([{ ...written, path }]))).toThrow(
      /not a path inside the tree/,
    );
  });

  it.each(["120000", "160000", "100600"])(
    "refuses the mode %s, which is no normal file",
    (mode) => {
      expect(() => parseManifest(manifest([{ ...written, mode }]))).toThrow(
        /mode/,
      );
    },
  );

  it.each([
    ["text that is not JSON", "{"],
    ["no object", "[]"],
    ["no ticket number", manifest([], { ticket: "7" })],
    ["a base that is no commit id", manifest([], { base: "main" })],
    ["no list of files", JSON.stringify({ ticket: 7, base: BASE })],
    ["an entry with no digest", manifest([{ path: "a", mode: "100644" }])],
    ["a path twice", manifest([deleted, deleted])],
  ])("refuses a manifest with %s and says who to tell", (_, text) => {
    expect(() => parseManifest(text)).toThrow(HoldingError);
    expect(() => parseManifest(text)).toThrow(/report the holding commit/);
  });
});
