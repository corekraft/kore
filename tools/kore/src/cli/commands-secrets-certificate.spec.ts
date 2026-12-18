import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  CERT_END_DATE,
  CERT_NAMES,
  kubectlList,
  SECRET_FIXTURE_JSON,
  tlsSecret,
} from "../testing/index.js";
import { certificateCommand } from "./commands-secrets-certificate.js";
import {
  otherRealDataRulesOf,
  type CaptureSources,
} from "./commands-secrets-certificate-sources.js";
import type { Runner } from "../runtime/index.js";
import { fakeContext, fakeRepository, parsedArgs } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("./output.js");

const RECOVERY = `age1${"p".repeat(58)}`;
const VPS = `age1${"q".repeat(58)}`;
const PROD = `age1${"s".repeat(58)}`;
const CIPHERTEXT = "AGE-ENCRYPTED-SECRET";
const OBJECT =
  "nonprod/certificate-capture/kore-platform-wildcard-tls/2026-12-17T04-05-06Z.json.age";

const SOPS_TEXT = `creation_rules:
  - path_regex: infra/environments/nonprod/secrets/.*\\.enc\\.yaml$
    age: ${VPS},${RECOVERY}
  - path_regex: infra/environments/prod/secrets/.*\\.enc\\.yaml$
    age: ${PROD},${RECOVERY}
  - path_regex: infra/environments/vps/secrets/.*\\.enc\\.yaml$
    age: ${VPS}
`;

function repositoryWith(features: Record<string, boolean>) {
  return fakeRepository({
    name: "nonprod",
    features,
    backup: { target: { kind: "r2", bucket: "kore-backups" } },
  });
}

function runnerListing(list: string) {
  const run = vi.fn(async () => ({ stdout: list, stderr: "", code: 0 }));
  const runner = { run } as unknown as Runner;
  return { runner, run };
}

function fakeSources() {
  const put = vi.fn(async () => {});
  const encrypt = vi.fn(async () => CIPHERTEXT);
  const sources: CaptureSources = {
    recipients: [VPS, RECOVERY],
    otherRealDataRules: [[PROD, RECOVERY]],
    store: { put },
    encrypt,
  };
  return { sources, put, encrypt };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-17T04:05:06.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

test("dry run lists each certificate Secret with its issuer, names and end date, and writes nothing", async () => {
  const { runner } = runnerListing(
    kubectlList([tlsSecret("kore-platform-wildcard-tls")]),
  );
  const readSources = vi.fn(async () => fakeSources().sources);
  const context = fakeContext({
    command: "secrets",
    action: "certificate",
    parsed: parsedArgs({}, ["capture"]),
    repository: repositoryWith({ "certificate-capture": true }),
    runner,
    json: true,
  });

  expect(await certificateCommand(context, readSources)).toBe(0);

  expect(context.mutate).not.toHaveBeenCalled();
  expect(readSources).not.toHaveBeenCalled();
  expect(print).toHaveBeenCalledWith(
    expect.objectContaining({
      status: "dry-run",
      secrets: [
        {
          name: "kore-platform-wildcard-tls",
          issuer: {
            name: "letsencrypt-production",
            kind: "ClusterIssuer",
            group: "cert-manager.io",
          },
          names: CERT_NAMES,
          endDate: CERT_END_DATE,
        },
      ],
    }),
    true,
  );
  expect(JSON.stringify(vi.mocked(print).mock.calls)).not.toContain(
    "FAKE-KEY-FIXTURE",
  );
});

test("a real run with certificate-capture off refuses before it reads a Secret", async () => {
  const { runner, run } = runnerListing("{}");
  const readSources = vi.fn(async () => fakeSources().sources);
  const context = fakeContext({
    command: "secrets",
    action: "certificate",
    parsed: parsedArgs({ write: true }, ["capture"]),
    repository: repositoryWith({ "certificate-capture": false }),
    runner,
  });

  await expect(certificateCommand(context, readSources)).rejects.toThrow(
    "certificate-capture is off in nonprod",
  );

  expect(run).not.toHaveBeenCalled();
  expect(readSources).not.toHaveBeenCalled();
});

test("a real run with certificate-capture on encrypts each Secret to exactly one recipient and prints object names only", async () => {
  const { runner } = runnerListing(
    kubectlList([tlsSecret("kore-platform-wildcard-tls")]),
  );
  const { sources, put, encrypt } = fakeSources();
  const context = fakeContext({
    command: "secrets",
    action: "certificate",
    parsed: parsedArgs({ write: true }, ["capture"]),
    repository: repositoryWith({ "certificate-capture": true }),
    runner,
    json: true,
  });

  expect(await certificateCommand(context, async () => sources)).toBe(0);

  expect(context.mutate).toHaveBeenCalledWith(
    "secrets certificate capture",
    expect.any(Function),
  );
  expect(encrypt).toHaveBeenCalledTimes(1);
  expect(encrypt).toHaveBeenCalledWith([RECOVERY], SECRET_FIXTURE_JSON);
  expect(put).toHaveBeenCalledWith(
    OBJECT,
    Buffer.from(CIPHERTEXT),
    "application/octet-stream",
  );
  const printed = JSON.stringify(vi.mocked(print).mock.calls);
  expect(printed).toContain(OBJECT);
  expect(printed).not.toContain("FAKE-KEY-FIXTURE");
  expect(printed).not.toContain(CIPHERTEXT);
});

test("a real run refuses two certificate Secrets with one name before it encrypts any", async () => {
  const { runner } = runnerListing(
    kubectlList([
      tlsSecret("kore-platform-wildcard-tls"),
      tlsSecret("kore-platform-wildcard-tls"),
    ]),
  );
  const { sources, put, encrypt } = fakeSources();
  const context = fakeContext({
    command: "secrets",
    action: "certificate",
    parsed: parsedArgs({ write: true }, ["capture"]),
    repository: repositoryWith({ "certificate-capture": true }),
    runner,
  });

  await expect(
    certificateCommand(context, async () => sources),
  ).rejects.toThrow("kore-platform-wildcard-tls");

  expect(encrypt).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
});

test("refuses a certificate command with no capture action, and names the action to run", async () => {
  const context = fakeContext({
    command: "secrets",
    action: "certificate",
    parsed: parsedArgs({ write: true }, ["capture-all"]),
    repository: repositoryWith({ "certificate-capture": true }),
  });

  await expect(certificateCommand(context)).rejects.toThrow(
    "run kore secrets certificate capture --environment nonprod",
  );
});

test("takes the real-data creation rules of the other environments from .sops.yaml, and skips the one it captures for", () => {
  expect(otherRealDataRulesOf(SOPS_TEXT, "nonprod")).toEqual([
    [PROD, RECOVERY],
    [VPS],
  ]);
});
