import { expect, test } from "vitest";
import { checkSignerTrusted } from "./bump-checklist-signer-trusted.js";

const workflow =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml";
const trusted = `${workflow}@${"a".repeat(40)}`;

test("signer-trusted passes when the signer is one of the exact subjects on the trust list", () => {
  expect(checkSignerTrusted(trusted, [trusted])).toEqual({
    item: "signer-trusted",
    verdict: "pass",
  });
});

test("signer-trusted keeps the pull request open and names the item when the signer is not on the trust list", () => {
  const other = `${workflow}@${"b".repeat(40)}`;
  expect(checkSignerTrusted(other, [trusted])).toMatchObject({
    item: "signer-trusted",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining(other),
  });
});

test("signer-trusted refuses a signer that matches a trusted subject only in part", () => {
  expect(checkSignerTrusted(`${trusted}/extra`, [trusted])).toMatchObject({
    item: "signer-trusted",
    verdict: "fail",
    pullRequest: "open",
  });
});

test("signer-trusted keeps the pull request open and names the item when the trust list is empty, so no signer is trusted", () => {
  expect(checkSignerTrusted(trusted, [])).toMatchObject({
    item: "signer-trusted",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("the trust list is empty"),
  });
});
