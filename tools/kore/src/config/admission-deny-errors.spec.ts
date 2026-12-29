import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import {
  admissionDenyErrors,
  admissionDenyValuesFile,
  readAdmissionDenyValues,
} from "./admission-deny-errors.js";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));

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

test("reads the deny values as empty text when the deny values file does not exist", async () => {
  vi.mocked(readFile).mockRejectedValueOnce(
    Object.assign(new Error("no such file"), { code: "ENOENT" }),
  );

  expect(await readAdmissionDenyValues("/repo")).toBe("");
});

test("passes any other read error on, naming the deny values file", async () => {
  vi.mocked(readFile).mockRejectedValueOnce(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );

  await expect(readAdmissionDenyValues("/repo")).rejects.toThrow(
    `cannot read ${admissionDenyValuesFile}: permission denied. Make that file readable by this user, then rerun the command.`,
  );
});
