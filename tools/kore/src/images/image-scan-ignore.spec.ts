import { expect, test } from "vitest";
import {
  grypeIgnoreConfig,
  parseImageScanIgnore,
  splitByExpiry,
} from "./image-scan-ignore.js";

const accepted = {
  image: "reference",
  vulnerability: "CVE-2026-0001",
  reason:
    "No fixed version exists, and the owner accepted the risk until the expiry date",
  expires: "2027-01-16",
};

test("reads an accepted finding with its reason and expiry date", () => {
  expect(parseImageScanIgnore(JSON.stringify({ entries: [accepted] }))).toEqual(
    [accepted],
  );
});

test("reads an ignore file with no entries as no accepted findings", () => {
  expect(parseImageScanIgnore('{"entries": []}')).toEqual([]);
});

test("refuses an ignore entry with no expiry date, and names the vulnerability", () => {
  const entry = {
    image: accepted.image,
    vulnerability: accepted.vulnerability,
    reason: accepted.reason,
  };
  expect(() =>
    parseImageScanIgnore(JSON.stringify({ entries: [entry] })),
  ).toThrow(
    'Ignore entry CVE-2026-0001 has no expiry date. Set "expires" to a date as YYYY-MM-DD.',
  );
});

test("refuses an ignore entry with no reason, and names the vulnerability", () => {
  const entry = {
    image: accepted.image,
    vulnerability: accepted.vulnerability,
    expires: accepted.expires,
  };
  expect(() =>
    parseImageScanIgnore(JSON.stringify({ entries: [entry] })),
  ).toThrow(
    "Ignore entry CVE-2026-0001 has no reason. Write why the finding is accepted.",
  );
});

test("refuses an expiry date that is not a calendar day, and shows the date it read", () => {
  const entry = { ...accepted, expires: "2027-02-30" };
  expect(() =>
    parseImageScanIgnore(JSON.stringify({ entries: [entry] })),
  ).toThrow(
    "Ignore entry CVE-2026-0001 has an expiry date that is not a calendar day: 2027-02-30. Use YYYY-MM-DD.",
  );
});

test("keeps an entry through its expiry day and drops it the day after", () => {
  expect(splitByExpiry([accepted], "2027-01-16")).toEqual({
    active: [accepted],
    expired: [],
  });
  expect(splitByExpiry([accepted], "2027-01-17")).toEqual({
    active: [],
    expired: [accepted],
  });
});

test("writes each entry it is given to the Grype config with its vulnerability ID and reason", () => {
  expect(JSON.parse(grypeIgnoreConfig([accepted]))).toEqual({
    ignore: [{ vulnerability: "CVE-2026-0001", reason: accepted.reason }],
  });
});

test("refuses an expiry date whose month is not a month, and says it is not a calendar day", () => {
  const entry = { ...accepted, expires: "2027-13-01" };
  expect(() =>
    parseImageScanIgnore(JSON.stringify({ entries: [entry] })),
  ).toThrow(
    "Ignore entry CVE-2026-0001 has an expiry date that is not a calendar day: 2027-13-01. Use YYYY-MM-DD.",
  );
});

test("refuses an ignore file that is not JSON, and says how to write it", () => {
  expect(() => parseImageScanIgnore("entries: []")).toThrow(
    "The image scan ignore file is not valid JSON. Write it as JSON-compatible YAML, as infra/catalog/image-scan-ignore.json is.",
  );
});

test("refuses an ignore entry that is not an object, and says what an entry holds", () => {
  expect(() => parseImageScanIgnore('{"entries": [null]}')).toThrow(
    "An ignore entry must be an object with image, vulnerability, reason and expires.",
  );
});

test("refuses an ignore entry with no image, and says to name the image by name or digest", () => {
  const entry = {
    vulnerability: accepted.vulnerability,
    reason: accepted.reason,
    expires: accepted.expires,
  };
  expect(() =>
    parseImageScanIgnore(JSON.stringify({ entries: [entry] })),
  ).toThrow(
    'Ignore entry CVE-2026-0001 has no image. Name the image by name or digest, such as "reference" or "sha256:...".',
  );
});

test("names an image by its name or by its digest", () => {
  const digest = `sha256:${"a".repeat(64)}`;
  const byDigest = { ...accepted, image: digest };
  expect(
    parseImageScanIgnore(JSON.stringify({ entries: [accepted, byDigest] })),
  ).toEqual([accepted, byDigest]);
});
