import { expect, test, vi } from "vitest";
import { drillAccessOf } from "./backup-drill-access.js";

const SECRET = "SECRETVALUEDONOTPRINT";
const KEY_ID = "AKIDVALUEDONOTPRINT";
const CREDENTIAL_PATH = "/run/drill/s3.env";
const ENV = {
  KORE_DRILL_IDENTITY_PATH: "/var/lib/kore-drill/identity.txt",
  KORE_BACKUP_ENDPOINT: "https://s3.example.test",
  KORE_BACKUP_REGION: "eu-west-1",
  KORE_BACKUP_PATH_STYLE: "true",
};
const CREDENTIALS_FILE = `AWS_ACCESS_KEY_ID=${KEY_ID}\nAWS_SECRET_ACCESS_KEY=${SECRET}\n`;

function access(overrides: Partial<Parameters<typeof drillAccessOf>[0]> = {}) {
  const log = vi.fn();
  const readFile = vi.fn(async () => CREDENTIALS_FILE);
  return {
    log,
    readFile,
    options: {
      env: ENV,
      bucket: "kore-backups",
      credentialPath: CREDENTIAL_PATH,
      log,
      readFile,
      ...overrides,
    },
  };
}

test("returns the identity path and a storage target on the bucket it was given", async () => {
  const { options } = access();

  const result = await drillAccessOf(options);

  expect(result.identity).toBe(ENV.KORE_DRILL_IDENTITY_PATH);
  expect(result.storage.target).toEqual({
    endpoint: "https://s3.example.test",
    bucket: "kore-backups",
    region: "eu-west-1",
    pathStyle: true,
  });
});

test("reads the S3 read credential from the path it was given and prints only that it is present", async () => {
  const { options, readFile, log } = access();

  const result = await drillAccessOf(options);

  expect(readFile).toHaveBeenCalledWith(CREDENTIAL_PATH);
  expect(result.storage.credentials).toEqual({
    accessKeyId: KEY_ID,
    secretAccessKey: SECRET,
  });
  expect(log).toHaveBeenCalledWith("credential present: yes");
  expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET);
  expect(JSON.stringify(log.mock.calls)).not.toContain(KEY_ID);
});

test("refuses when KORE_DRILL_IDENTITY_PATH is not set, naming the variable", async () => {
  const { options } = access({
    env: { ...ENV, KORE_DRILL_IDENTITY_PATH: undefined },
  });

  await expect(drillAccessOf(options)).rejects.toThrow(
    "KORE_DRILL_IDENTITY_PATH is not set",
  );
});

test("refuses a credential file with no secret key, naming the key and never a value", async () => {
  const { options, log } = access({
    readFile: async () => `AWS_ACCESS_KEY_ID=${KEY_ID}\n`,
  });

  const error = await drillAccessOf(options).catch((caught: Error) => caught);

  expect((error as Error).message).toContain("AWS_SECRET_ACCESS_KEY");
  expect((error as Error).message).not.toContain(KEY_ID);
  expect(log).toHaveBeenCalledWith("credential present: no");
});

test("names the credential path and its error code, and prints no value, when the file cannot be read", async () => {
  const missing = Object.assign(new Error("no such file"), { code: "ENOENT" });
  const { options, log } = access({
    readFile: async () => {
      throw missing;
    },
  });

  const error = await drillAccessOf(options).catch((caught: Error) => caught);

  expect((error as Error).message).toContain(CREDENTIAL_PATH);
  expect((error as Error).message).toContain("ENOENT");
  expect(log).toHaveBeenCalledWith("credential present: no");
});
