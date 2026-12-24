import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import {
  OWN_TARGET_DOCUMENT,
  OWN_TARGET_TICKET,
} from "./own-target-refusal.js";

const REPOSITORY_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

test("the ticket text names the ticket by its number, its title and its link, so a reader can open it", () => {
  expect(OWN_TARGET_TICKET).toContain("ticket 8927");
  expect(OWN_TARGET_TICKET).toContain(
    '"A database with its own backup target has no allowed key source"',
  );
  expect(OWN_TARGET_TICKET).toContain(
    "https://github.com/corekraft/kore/issues/8927",
  );
});

test("the document named in a refusal exists in the repository, so the reader finds why the refusal stands", () => {
  expect(existsSync(resolve(REPOSITORY_ROOT, OWN_TARGET_DOCUMENT))).toBe(true);
});

test("the document named in a refusal says that both own-target paths refuse", () => {
  const text = readFileSync(
    resolve(REPOSITORY_ROOT, OWN_TARGET_DOCUMENT),
    "utf8",
  );
  expect(text).toContain("write-credential");
  expect(text).toContain("restore");
  expect(text).toContain("refuse");
});
