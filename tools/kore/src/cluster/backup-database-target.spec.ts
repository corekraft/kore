import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  databaseStoreConfig,
  ownTargetOf,
  type OwnTarget,
} from "./backup-database-target.js";

const SHARED = {
  endpoint: "https://s3.example.com",
  bucket: "kore-backups",
  region: "auto",
  pathStyle: true,
};
const OWN: OwnTarget = {
  bucket: "kore-flagger-backups",
  credentialSecret: "flagger-backup-write",
  servicePath: {
    organization: "corekraft",
    suborganization: "platform",
    service: "flagger",
  },
};

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "backup-credentials-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function mount(keys: Record<string, string>): Promise<void> {
  await mkdir(join(directory, "flag-service-db"));
  for (const [key, value] of Object.entries(keys)) {
    await writeFile(join(directory, "flag-service-db", key), value);
  }
}

const config = (credentialsDir: string | undefined = directory) =>
  databaseStoreConfig(SHARED, "flag-service-db", OWN, credentialsDir);

test("a database with its own target writes to its bucket with its own key, at the shared endpoint, region and path style", async () => {
  await mount({ AWS_ACCESS_KEY_ID: "ID", AWS_SECRET_ACCESS_KEY: "SECRET" });
  expect(await config()).toEqual({
    target: { ...SHARED, bucket: "kore-flagger-backups" },
    credentials: { accessKeyId: "ID", secretAccessKey: "SECRET" },
  });
});

test("a missing credential is refused with the database, the Secret and the key, and says that the shared bucket is not used", async () => {
  await expect(config()).rejects.toThrow(
    /flag-service-db has no AWS_ACCESS_KEY_ID.*ENOENT.*Secret flagger-backup-write.*never goes to the shared bucket/,
  );
});

test("an empty key is refused like a missing one, and the message prints no value of the other key", async () => {
  await mount({ AWS_ACCESS_KEY_ID: "ID-VALUE", AWS_SECRET_ACCESS_KEY: "" });
  const error = await config().catch((caught: unknown) => String(caught));
  expect(error).toContain("flag-service-db has no AWS_SECRET_ACCESS_KEY");
  expect(error).not.toContain("ID-VALUE");
});

test("a job with no credentials directory refuses the database, not the whole run", async () => {
  await expect(
    databaseStoreConfig(SHARED, "flag-service-db", OWN, undefined),
  ).rejects.toThrow("--credentials-dir is required for flag-service-db");
});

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
