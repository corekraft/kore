import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  absentLedgerCopyCredential,
  ledgerCopyCredentials,
  parseLedgerCopyCredential,
} from "./ledger-copy-credential.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));

type Environment = Parameters<typeof ledgerCopyCredentials>[0];
const ENVIRONMENT = {
  name: "vps",
  features: { "ledger-offsite-copy": true },
} as unknown as Environment;

const fakeValue = (text: string): string => text.split("~").join("-");
const ACCESS_KEY = fakeValue("FAKE~WRITE~KEY");
const SECRET_KEY = fakeValue("fake~write~value");
const DOCUMENT = JSON.stringify({
  AWS_ACCESS_KEY_ID: ACCESS_KEY,
  AWS_SECRET_ACCESS_KEY: SECRET_KEY,
});
const CREDENTIAL = "ledger-copy-write";
const SHAPE = `the document must hold exactly AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY; follow the section "Owner steps" in the record about the ledger copy write credential, 0314-the-ledger-copy-write-credential-is-a-recorded-exception-to-secrets-living-only-in-the-store.md, to re-create the credential, then rerun`;

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "ledger-copy-credential-"));
  vi.mocked(featureEnabled).mockReturnValue(true);
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

test("refuses to read the credential while ledger-offsite-copy is off, naming the flag and opening no file", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  await writeFile(join(folder, CREDENTIAL), DOCUMENT);

  const error = await ledgerCopyCredentials(ENVIRONMENT, {
    CREDENTIALS_DIRECTORY: folder,
  }).catch((refused: Error) => refused);

  expect(featureEnabled).toHaveBeenCalledWith(
    ENVIRONMENT,
    "ledger-offsite-copy",
  );
  expect((error as Error).message).toBe(
    "ledger-offsite-copy is off in vps, so no ledger copy credential was read; the flag turns on only through harness flag activate, after its live-run outcome is recorded",
  );
  expect((error as Error).message).not.toContain(ACCESS_KEY);
  expect((error as Error).message).not.toContain(SECRET_KEY);
});

test("reads the write credential by its name from the folder that CREDENTIALS_DIRECTORY names", async () => {
  await writeFile(join(folder, CREDENTIAL), DOCUMENT);

  expect(
    await ledgerCopyCredentials(ENVIRONMENT, { CREDENTIALS_DIRECTORY: folder }),
  ).toEqual({ accessKeyId: ACCESS_KEY, secretAccessKey: SECRET_KEY });
});

test("is absent, with the cause named, when CREDENTIALS_DIRECTORY is not set", async () => {
  expect(await absentLedgerCopyCredential({})).toBe(
    "CREDENTIALS_DIRECTORY is not set, so systemd loaded no ledger-copy-write credential",
  );
});

test("is absent with the path it looked for, when the folder is missing or holds only a file of another name that holds no value", async () => {
  const cause = `no ledger-copy-write credential at ${join(folder, CREDENTIAL)}`;
  await writeFile(join(folder, `${CREDENTIAL}.bak`), DOCUMENT);

  expect(
    await absentLedgerCopyCredential({ CREDENTIALS_DIRECTORY: folder }),
  ).toBe(cause);
  expect(
    await absentLedgerCopyCredential({
      CREDENTIALS_DIRECTORY: join(folder, "not-created"),
    }),
  ).toBe(
    `no ledger-copy-write credential at ${join(folder, "not-created", CREDENTIAL)}`,
  );
});

test("names a missing or extra key, and never a value, when the document is refused", () => {
  const path = join(folder, CREDENTIAL);
  const refusal = (text: string): string => {
    try {
      parseLedgerCopyCredential(text, path);
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error("the document parsed, so no refusal exists");
  };
  const missing = refusal(JSON.stringify({ AWS_ACCESS_KEY_ID: ACCESS_KEY }));
  const extra = refusal(
    JSON.stringify({ ...JSON.parse(DOCUMENT), SECRET_NAME: SECRET_KEY }),
  );
  const notJson = refusal(`not-json ${SECRET_KEY}`);

  expect(missing).toBe(
    `AWS_SECRET_ACCESS_KEY in ${path} is missing or empty; ${SHAPE}`,
  );
  expect(extra).toBe(`${path} holds the key SECRET_NAME; ${SHAPE}`);
  expect(notJson).toBe(`${path} is not one JSON object; ${SHAPE}`);
  for (const message of [missing, extra, notJson]) {
    expect(message).not.toContain(ACCESS_KEY);
    expect(message).not.toContain(SECRET_KEY);
  }
});
