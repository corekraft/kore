import { expect, test } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import {
  admissionDenyErrors,
  admissionDenyValuesFile,
} from "./admission-deny-errors.js";

const bothFlagsOn = fakeEnvironment({
  name: "nonprod",
  features: { "application-admission-deny": true, "database-backups": true },
});

test("refuses application-admission-deny with database-backups on while the deny values file does not name both backup namespaces", () => {
  const errors = admissionDenyErrors(
    bothFlagsOn,
    '"kore-registry",\n"kore-system",\n',
  );

  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain("application-admission-deny");
  expect(errors[0]).toContain("database-backups");
  expect(errors[0]).toContain(admissionDenyValuesFile);
  expect(errors[0]).toContain('"kore-backup" and "kore-backup-freshness"');
});

test("passes application-admission-deny with database-backups on when the deny values file names both backup namespaces", () => {
  expect(
    admissionDenyErrors(
      bothFlagsOn,
      '"kore-backup",\n"kore-backup-freshness",\n"kore-system",\n',
    ),
  ).toEqual([]);
});
