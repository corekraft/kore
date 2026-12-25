import { expect, test } from "vitest";
import {
  databaseCause,
  databaseProblem,
  type DatabaseCheck,
} from "./image-scan-judge.js";

const scanTime = "2027-01-10T06:00:00Z";
const databaseFrom = "https://example.invalid/vulnerability-db.tar.zst";

function databaseBuilt(built: string): DatabaseCheck {
  return {
    status: { schemaVersion: "v6.1.3", built, from: databaseFrom },
  };
}

test("refuses a database built more than a day after this scan", () => {
  const check = databaseBuilt("2027-01-11T06:00:01Z");
  expect(databaseProblem(check, scanTime)).toContain(
    "built 2027-01-11T06:00:01Z",
  );
  expect(databaseCause(check, scanTime)).toBe("database out of date");
});

test("accepts a database built up to a day after this scan", () => {
  expect(
    databaseProblem(databaseBuilt("2027-01-11T06:00:00Z"), scanTime),
  ).toBeUndefined();
});
