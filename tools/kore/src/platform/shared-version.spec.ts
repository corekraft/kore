import { expect, test } from "vitest";
import { readSharedVersion } from "./shared-version.js";

const commit = "0123456789abcdef0123456789abcdef01234567";

test("readSharedVersion gives the commit that the environment names in sharedVersion, so both shared folders render at that commit", () => {
  expect(readSharedVersion("nonprod", { sharedVersion: commit })).toBe(commit);
});

test("readSharedVersion gives no version while sharedVersion is absent, so the render keeps today's behavior", () => {
  expect(readSharedVersion("nonprod", {})).toBeUndefined();
});

test("readSharedVersion gives no version while sharedVersion is an empty string, so the render keeps today's behavior", () => {
  expect(readSharedVersion("nonprod", { sharedVersion: "" })).toBeUndefined();
});

test("readSharedVersion refuses a commit shorter than 40 characters and names the command that gives the full commit", () => {
  expect(() =>
    readSharedVersion("nonprod", { sharedVersion: commit.slice(0, 12) }),
  ).toThrow("git rev-parse origin/main");
});

test("readSharedVersion refuses a word that is not a commit and names the environment file it read", () => {
  expect(() => readSharedVersion("nonprod", { sharedVersion: "main" })).toThrow(
    "infra/environments/nonprod/environment.yaml",
  );
});

test("readSharedVersion refuses a commit in uppercase hexadecimal, because git writes lowercase", () => {
  expect(() =>
    readSharedVersion("prod", { sharedVersion: commit.toUpperCase() }),
  ).toThrow("lowercase");
});

test("readSharedVersion refuses a value that is not a string, and shows the value it read", () => {
  expect(() => readSharedVersion("nonprod", { sharedVersion: null })).toThrow(
    "null",
  );
});
