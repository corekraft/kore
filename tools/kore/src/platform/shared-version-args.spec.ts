import { expect, test } from "vitest";
import { sharedVersionArgs } from "./shared-version-args.js";

const commit = "0123456789abcdef0123456789abcdef01234567";

test("a named version gives the chart its sharedVersion, so the render names that version", () => {
  expect(sharedVersionArgs("nonprod", { sharedVersion: commit })).toEqual([
    "--set-string",
    `sharedVersion=${commit}`,
  ]);
});

test("an absent sharedVersion gives no argument, so the render keeps today's behavior", () => {
  expect(sharedVersionArgs("nonprod", {})).toEqual([]);
});

test("an empty sharedVersion gives no argument, so the render keeps today's behavior", () => {
  expect(sharedVersionArgs("nonprod", { sharedVersion: "" })).toEqual([]);
});

test("a sharedVersion that is not a full commit stops the render with the refusal that names the fix", () => {
  expect(() =>
    sharedVersionArgs("prod", { sharedVersion: commit.slice(0, 12) }),
  ).toThrow("git rev-parse origin/main");
});
