import { expect, test } from "vitest";
import { ownTargetOf, type OwnTarget } from "./backup-database-target.js";

const OWN: OwnTarget = {
  bucket: "kore-flagger-backups",
  credentialSecret: "flagger-backup-write",
  servicePath: {
    organization: "corekraft",
    suborganization: "platform",
    service: "flagger",
  },
};

test("an entry with a bucket, a credential Secret and a path has its own target, and an entry with none of them has none", () => {
  expect(ownTargetOf({ cluster: "flag-service-db", ...OWN }, 0)).toEqual(OWN);
  expect(ownTargetOf({ cluster: "leads-db" }, 0)).toBeUndefined();
});

test("an entry with only a part of its own target is refused by its index and the missing part, so no backup lands in the shared bucket by mistake", () => {
  for (const missing of ["bucket", "credentialSecret", "servicePath"]) {
    expect(() => ownTargetOf({ ...OWN, [missing]: undefined }, 2)).toThrow(
      `--databases entry 2 has its own target with no ${missing}`,
    );
  }
});

test("a service path that misses a part is refused by its index and part", () => {
  expect(() =>
    ownTargetOf(
      { ...OWN, servicePath: { ...OWN.servicePath, service: "" } },
      0,
    ),
  ).toThrow("--databases entry 0 has a servicePath with no service");
  expect(() => ownTargetOf({ ...OWN, servicePath: "flagger" }, 0)).toThrow(
    "--databases entry 0 has a servicePath with no organization",
  );
});
