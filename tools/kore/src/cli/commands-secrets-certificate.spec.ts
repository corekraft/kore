import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  CERT_END_DATE,
  CERT_NAMES,
  kubectlList,
  SECRET_FIXTURE_JSON,
  tlsSecret,
} from "../testing/index.js";
import { certificateCommand } from "./commands-secrets-certificate.js";
import type { CaptureSources } from "./commands-secrets-certificate-sources.js";
import type { Runner } from "../runtime/index.js";
import { fakeContext, fakeRepository, parsedArgs } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("./output.js");

const RECOVERY = `age1${"p".repeat(58)}`;
const VPS = `age1${"q".repeat(58)}`;
const PROD = `age1${"s".repeat(58)}`;
const OBJECT =
  "nonprod/certificate-capture/kore-platform-wildcard-tls/2026-12-17T04-05-06Z.json.age";
const SECRET = tlsSecret("kore-platform-wildcard-tls");
const TLS = kubectlList([SECRET]);

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-17T04:05:06.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

function contextOf(
  list: string,
  features: Record<string, boolean>,
  flags: Record<string, boolean> = {},
  positional = ["capture"],
) {
  const run = vi.fn(async () => ({ stdout: list, stderr: "", code: 0 }));
  const context = fakeContext({
    command: "secrets",
    action: "certificate",
    parsed: parsedArgs(flags, positional),
    repository: fakeRepository({
      name: "nonprod",
      features,
      backup: { target: { kind: "r2", bucket: "kore-backups" } },
    }),
    runner: { run } as unknown as Runner,
    json: true,
  });
  return { context, run };
}

function sourcesOf() {
  const put = vi.fn(async () => {});
  const encrypt = vi.fn(async () => "AGE-ENCRYPTED-SECRET");
  const sources: CaptureSources = {
    recipients: [VPS, RECOVERY],
    otherRealDataRules: [[PROD, RECOVERY]],
    store: { put, list: vi.fn(async () => []) },
    encrypt,
  };
  return { sources, put, encrypt, readSources: vi.fn(async () => sources) };
}

test("dry run lists each certificate Secret with its issuer, names and end date, and writes nothing", async () => {
  const { context } = contextOf(TLS, { "certificate-capture": true });
  const { readSources } = sourcesOf();

  expect(await certificateCommand(context, readSources)).toBe(0);

  expect(context.mutate).not.toHaveBeenCalled();
  expect(readSources).not.toHaveBeenCalled();
  const printed = JSON.stringify(vi.mocked(print).mock.calls);
  expect(printed).not.toContain("FAKE-KEY-FIXTURE");
  expect(print).toHaveBeenCalledWith(
    expect.objectContaining({
      status: "dry-run",
      secrets: [
        {
          name: "kore-platform-wildcard-tls",
          issuer: expect.objectContaining({ name: "letsencrypt-production" }),
          names: CERT_NAMES,
          endDate: CERT_END_DATE,
        },
      ],
    }),
    true,
  );
});

test("a real run with certificate-capture off refuses before it reads a Secret", async () => {
  const { context, run } = contextOf(
    TLS,
    { "certificate-capture": false },
    { write: true },
  );
  const { readSources } = sourcesOf();

  await expect(certificateCommand(context, readSources)).rejects.toThrow(
    "certificate-capture is off in nonprod",
  );

  expect(run).not.toHaveBeenCalled();
  expect(readSources).not.toHaveBeenCalled();
});

test("a real run encrypts each Secret to exactly one recipient, stores it, and prints object names only", async () => {
  const { context } = contextOf(
    TLS,
    { "certificate-capture": true },
    { write: true },
  );
  const { sources, put, encrypt } = sourcesOf();

  expect(await certificateCommand(context, async () => sources)).toBe(0);

  expect(context.mutate).toHaveBeenCalledWith(
    "secrets certificate capture",
    expect.any(Function),
  );
  expect(encrypt).toHaveBeenCalledTimes(1);
  expect(encrypt).toHaveBeenCalledWith([RECOVERY], SECRET_FIXTURE_JSON);
  expect(put).toHaveBeenCalledWith(
    OBJECT,
    Buffer.from("AGE-ENCRYPTED-SECRET"),
    "application/octet-stream",
  );
  const printed = JSON.stringify(vi.mocked(print).mock.calls);
  expect(printed).toContain(OBJECT);
  expect(printed).not.toContain("FAKE-KEY-FIXTURE");
});

test("a real run refuses two certificate Secrets with one name before it encrypts any", async () => {
  const list = kubectlList([SECRET, SECRET]);
  const { context } = contextOf(
    list,
    { "certificate-capture": true },
    { write: true },
  );
  const { sources, put, encrypt } = sourcesOf();

  await expect(
    certificateCommand(context, async () => sources),
  ).rejects.toThrow("kore-platform-wildcard-tls");

  expect(encrypt).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
});

test("refuses a certificate command with no capture action, and names the action to run", async () => {
  const { context } = contextOf(
    TLS,
    { "certificate-capture": true },
    { write: true },
    ["capture-all"],
  );

  await expect(certificateCommand(context)).rejects.toThrow(
    "run kore secrets certificate capture --environment nonprod",
  );
});
