import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import {
  encryptDump,
  ObjectExistsError,
  s3ObjectAdmin,
  s3ObjectStore,
  stageLedgerCopy,
} from "../src/cluster/index.js";
import { PLACEHOLDER_RECIPIENT } from "../src/config/index.js";
import type { Runner } from "../src/runtime/index.js";

const LEDGER =
  '{"kind":"platform.rolled-out"}\n{"kind":"orchestrate.tick-plan"}\n';
const CIPHERTEXT =
  "-----BEGIN AGE ENCRYPTED FILE-----\nEXAMPLE\n-----END AGE ENCRYPTED FILE-----\n";
const LATER_CIPHERTEXT =
  "-----BEGIN AGE ENCRYPTED FILE-----\nLATER\n-----END AGE ENCRYPTED FILE-----\n";
const VPS = `age1${"q".repeat(58)}`;
const RECOVERY = `age1${"z".repeat(58)}`;
const ENVIRONMENT = { name: "vps", features: { "ledger-offsite-copy": true } };
const FIRST = new Date("2026-12-03T04:05:06.000Z");
const SECOND = new Date("2026-12-04T04:05:06.000Z");
const OBJECT = "vps/stage-ledger/2026-12-03T04-05-06Z.jsonl.age";
const MANIFEST = `${OBJECT}.manifest.json`;
const LATER_OBJECT = "vps/stage-ledger/2026-12-04T04-05-06Z.jsonl.age";
const LATER_MANIFEST = `${LATER_OBJECT}.manifest.json`;
const TARGET = {
  endpoint: "https://s3.example.com",
  bucket: "backups",
  region: "eu-west-1",
  pathStyle: true,
};
const CREDENTIALS = {
  accessKeyId: "AKIA-WRITE-EXAMPLE",
  secretAccessKey: "write-secret-EXAMPLE",
};

interface Sent {
  url: string;
  ifNoneMatch: string | null;
  body: string;
}

function addressOf(url: string | URL | Request): string {
  if (typeof url === "string") {
    return url;
  }
  return url instanceof URL ? url.href : url.url;
}

function listingOf(keys: readonly string[]): string {
  const entries = keys
    .map((key) => `<Contents><Key>${key}</Key></Contents>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><IsTruncated>false</IsTruncated>${entries}</ListBucketResult>`;
}

function fakeBucket() {
  const objects = new Map<string, string>();
  const sent: Sent[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
    const address = addressOf(url);
    if (init?.method === undefined || init.method === "GET") {
      const prefix = new URL(address).searchParams.get("prefix") ?? "";
      const keys = [...objects.keys()].filter((key) => key.startsWith(prefix));
      return new Response(listingOf(keys), { status: 200 });
    }
    const key = new URL(address).pathname.replace(/^\/backups\//, "");
    const body = init?.body ? await new Response(init.body).text() : "";
    const ifNoneMatch = new Headers(init?.headers).get("if-none-match");
    sent.push({ url: address, ifNoneMatch, body });
    if (ifNoneMatch === "*" && objects.has(key)) {
      return new Response(null, { status: 412 });
    }
    objects.set(key, body);
    return new Response(null, { status: 200 });
  });
  return { fetch, objects, sent };
}

function scriptedAge() {
  const state = { output: CIPHERTEXT };
  const calls: {
    command: string;
    args: readonly string[];
    input?: string | undefined;
  }[] = [];
  const runner: Runner = {
    run: async (command, args, options) => {
      calls.push({ command, args, input: options?.input });
      return { stdout: state.output, stderr: "", code: 0 };
    },
  };
  return { runner, calls, state };
}

function ledgerCopy(options: {
  bucket: ReturnType<typeof fakeBucket>;
  age: ReturnType<typeof scriptedAge>;
  now: Date;
  environment?: { name: string; features: Record<string, boolean> };
  recipients?: readonly string[];
}) {
  return stageLedgerCopy({
    environment: options.environment ?? ENVIRONMENT,
    recipients: options.recipients ?? [VPS, RECOVERY],
    kind: "interim",
    store: s3ObjectStore({
      target: TARGET,
      credentials: CREDENTIALS,
      now: () => options.now,
      fetch: options.bucket.fetch,
    }),
    list: s3ObjectAdmin({
      target: TARGET,
      credentials: CREDENTIALS,
      now: () => options.now,
      fetch: options.bucket.fetch,
    }).list,
    encrypt: (recipients, plaintext) =>
      encryptDump(options.age.runner, recipients, plaintext),
    now: () => options.now,
  });
}

test("the copy sends only ciphertext, under the ledger prefix, beside a manifest that describes that ciphertext", async () => {
  const bucket = fakeBucket();
  const age = scriptedAge();

  await ledgerCopy({ bucket, age, now: FIRST }).copy(LEDGER);

  expect(age.calls).toEqual([
    {
      command: "age",
      args: ["--armor", "--recipient", VPS, "--recipient", RECOVERY],
      input: LEDGER,
    },
  ]);
  expect(bucket.objects.get(OBJECT)).toBe(CIPHERTEXT);
  expect(JSON.parse(bucket.objects.get(MANIFEST) ?? "null")).toEqual({
    version: 1,
    environment: "vps",
    createdAt: FIRST.toISOString(),
    contents: { kind: "stage-ledger", format: "jsonl" },
    artifact: {
      file: "2026-12-03T04-05-06Z.jsonl.age",
      sha256: createHash("sha256").update(CIPHERTEXT).digest("hex"),
      bytes: Buffer.byteLength(CIPHERTEXT),
    },
    target: { kind: "interim" },
    recipients: [VPS, RECOVERY],
  });
  expect(bucket.sent.map(({ url }) => url)).toEqual([
    `https://s3.example.com/backups/${OBJECT}`,
    `https://s3.example.com/backups/${MANIFEST}`,
  ]);
  for (const { body } of bucket.sent) {
    expect(body).not.toContain("platform.rolled-out");
  }
});

test("a second copy at the same instant is refused, and the earlier copy's object and manifest are kept as they were", async () => {
  const bucket = fakeBucket();
  const age = scriptedAge();
  await ledgerCopy({ bucket, age, now: FIRST }).copy(LEDGER);
  const earlierObject = bucket.objects.get(OBJECT);
  const earlierManifest = bucket.objects.get(MANIFEST);
  age.state.output = LATER_CIPHERTEXT;

  await expect(
    ledgerCopy({ bucket, age, now: FIRST }).copy(LEDGER),
  ).rejects.toBeInstanceOf(ObjectExistsError);

  expect(bucket.objects.get(OBJECT)).toBe(earlierObject);
  expect(bucket.objects.get(MANIFEST)).toBe(earlierManifest);
  expect(bucket.sent).toHaveLength(3);
  expect(bucket.sent[2]).toMatchObject({
    url: `https://s3.example.com/backups/${OBJECT}`,
    ifNoneMatch: "*",
  });
});

test("a copy at a later instant adds its own object and manifest, and the earlier copy is kept", async () => {
  const bucket = fakeBucket();
  const age = scriptedAge();
  await ledgerCopy({ bucket, age, now: FIRST }).copy(LEDGER);
  age.state.output = LATER_CIPHERTEXT;

  await ledgerCopy({ bucket, age, now: SECOND }).copy(LEDGER);

  expect(Array.from(bucket.objects.keys())).toEqual([
    OBJECT,
    MANIFEST,
    LATER_OBJECT,
    LATER_MANIFEST,
  ]);
  expect(bucket.objects.get(OBJECT)).toBe(CIPHERTEXT);
  expect(bucket.objects.get(LATER_OBJECT)).toBe(LATER_CIPHERTEXT);
});

test("a placeholder recipient is refused before anything is encrypted or sent", async () => {
  const bucket = fakeBucket();
  const age = scriptedAge();

  await expect(
    ledgerCopy({
      bucket,
      age,
      now: FIRST,
      recipients: [PLACEHOLDER_RECIPIENT, RECOVERY],
    }).copy(LEDGER),
  ).rejects.toThrow(
    `the recipient ${PLACEHOLDER_RECIPIENT} is still the placeholder`,
  );
  expect(age.calls).toEqual([]);
  expect(bucket.sent).toEqual([]);
});

test("while ledger-offsite-copy is off nothing is encrypted and nothing is sent", async () => {
  const bucket = fakeBucket();
  const age = scriptedAge();

  await expect(
    ledgerCopy({
      bucket,
      age,
      now: FIRST,
      environment: { name: "vps", features: { "ledger-offsite-copy": false } },
    }).copy(LEDGER),
  ).rejects.toThrow("ledger-offsite-copy is off in vps");
  expect(age.calls).toEqual([]);
  expect(bucket.sent).toEqual([]);
});

test("a copy made more than 48 hours after the newest verified copy reports the gap, and still stores its own copy", async () => {
  const bucket = fakeBucket();
  const age = scriptedAge();
  await ledgerCopy({ bucket, age, now: FIRST }).copy(LEDGER);
  const LATE = new Date("2026-12-07T04:05:06.000Z");
  age.state.output = LATER_CIPHERTEXT;

  const result = await ledgerCopy({ bucket, age, now: LATE }).copy(LEDGER);

  expect(result.warning).toBe(
    "the newest verified stage ledger copy was made at 2026-12-03T04:05:06.000Z, more than 48 hours before this run at 2026-12-07T04:05:06.000Z; a daily copy has been missed, so check the run log of kore-ledger-copy.timer with journalctl -u kore-ledger-copy.service on kore-agents",
  );
  expect(
    bucket.objects.get("vps/stage-ledger/2026-12-07T04-05-06Z.jsonl.age"),
  ).toBe(LATER_CIPHERTEXT);
});
