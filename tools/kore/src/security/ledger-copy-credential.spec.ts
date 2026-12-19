import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  absentLedgerCopyCredential,
  ledgerCopyCredentials,
  parseLedgerCopyCredential,
} from "./ledger-copy-credential.js";

const fakeValue = (text: string): string => text.split("~").join("-");
const ACCESS_KEY = fakeValue("FAKE~WRITE~KEY");
const SECRET_KEY = fakeValue("fake~write~value");
const DOCUMENT = JSON.stringify({
  AWS_ACCESS_KEY_ID: ACCESS_KEY,
  AWS_SECRET_ACCESS_KEY: SECRET_KEY,
});
const CREDENTIAL = "ledger-copy-write";
const SHAPE =
  "the document must hold exactly AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY; re-create the credential as docs/operations/ledger-offsite-copy.md describes, then rerun";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "ledger-copy-credential-"));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

function parseMessage(text: string): string {
  try {
    parseLedgerCopyCredential(text, join(folder, CREDENTIAL));
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("the document parsed, so no refusal message exists");
}

test("reads the write credential by its name from the folder that CREDENTIALS_DIRECTORY names", async () => {
  await writeFile(join(folder, CREDENTIAL), DOCUMENT);

  expect(
    await ledgerCopyCredentials({ CREDENTIALS_DIRECTORY: folder }),
  ).toEqual({ accessKeyId: ACCESS_KEY, secretAccessKey: SECRET_KEY });
});

test("is absent, with the cause named, when CREDENTIALS_DIRECTORY is not set", async () => {
  expect(await absentLedgerCopyCredential({})).toBe(
    "CREDENTIALS_DIRECTORY is not set, so systemd loaded no ledger-copy-write credential",
  );
});

test("is absent, with the path it looked for, when the folder holds no credential of that name", async () => {
  expect(
    await absentLedgerCopyCredential({ CREDENTIALS_DIRECTORY: folder }),
  ).toBe(`no ledger-copy-write credential at ${join(folder, CREDENTIAL)}`);
});

test("is absent, not an error, when the credentials folder itself does not exist", async () => {
  const missing = join(folder, "not-created");

  expect(
    await absentLedgerCopyCredential({ CREDENTIALS_DIRECTORY: missing }),
  ).toBe(`no ledger-copy-write credential at ${join(missing, CREDENTIAL)}`);
});

test("never reads a file of another name in the folder, and its absence message holds no value", async () => {
  await writeFile(join(folder, `${CREDENTIAL}.bak`), DOCUMENT);

  const cause = await absentLedgerCopyCredential({
    CREDENTIALS_DIRECTORY: folder,
  });

  expect(cause).toBe(
    `no ledger-copy-write credential at ${join(folder, CREDENTIAL)}`,
  );
  expect(cause).not.toContain(ACCESS_KEY);
  expect(cause).not.toContain(SECRET_KEY);
});

test("names a missing key by name, and holds no value, when the document has only one key", () => {
  const message = parseMessage(
    JSON.stringify({ AWS_ACCESS_KEY_ID: ACCESS_KEY }),
  );

  expect(message).toBe(
    `AWS_SECRET_ACCESS_KEY in ${join(folder, CREDENTIAL)} is missing or empty; ${SHAPE}`,
  );
  expect(message).not.toContain(ACCESS_KEY);
});

test("names an extra key by name, and holds no value, when a key is not one of the two", () => {
  const message = parseMessage(
    JSON.stringify({
      AWS_ACCESS_KEY_ID: ACCESS_KEY,
      AWS_SECRET_ACCESS_KEY: SECRET_KEY,
      SECRET_NAME: SECRET_KEY,
    }),
  );

  expect(message).toBe(
    `${join(folder, CREDENTIAL)} holds the key SECRET_NAME; ${SHAPE}`,
  );
  expect(message).not.toContain(SECRET_KEY);
});

test("refuses text that is not one JSON object, without echoing the text", () => {
  const message = parseMessage(`not-json ${SECRET_KEY}`);

  expect(message).toBe(
    `${join(folder, CREDENTIAL)} is not one JSON object; ${SHAPE}`,
  );
  expect(message).not.toContain(SECRET_KEY);
});
