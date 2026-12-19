import { expect, test } from "vitest";
import {
  copyFacts,
  renderPlatformConfig,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";
import {
  chart,
  databaseRoutes,
  documents,
} from "./platform.postgresql-chart-support.js";

const backups = ["--set", "databaseBackups=true"];
const roleSplit = ["--set", "databaseRoleSplit=true"];
const serviceClassInstances = ["--set", "serviceClassInstances=true"];

const AGE_IDENTITY = "AGE-SECRET-KEY";
const S3_WRITE_ALL_OR_DELETE = /s3:(\*|Put\*|Delete[A-Za-z]*)/g;
const KEY_NAME = /([A-Za-z0-9_./-]+):(?=\s|$)/gm;
const IDENTITY_KEY_NAME = /identity|(^|[^a-z])age([^a-z]|$)/i;

function findingsIn(document: string): string[] {
  const findings: string[] = [];
  if (document.includes(AGE_IDENTITY)) {
    findings.push(`the age identity text ${AGE_IDENTITY}`);
  }
  for (const [action] of document.matchAll(S3_WRITE_ALL_OR_DELETE)) {
    findings.push(`the S3 action ${action}`);
  }
  for (const [, key] of document.matchAll(KEY_NAME)) {
    if (IDENTITY_KEY_NAME.test(key ?? "")) {
      findings.push(`the key name ${key}`);
    }
  }
  return findings;
}

function describe(document: string): string {
  const name = /^kind: (\S+)$/m.exec(document)?.[1];
  return name ? `a ${name} object` : "an unnamed object";
}

test("a document that carries the age identity text is flagged", () => {
  const findings = findingsIn(
    "kind: Secret\nstringData:\n  value: AGE-SECRET-KEY-1QQQ\n",
  );
  expect(findings).toEqual(["the age identity text AGE-SECRET-KEY"]);
});

test("a document that grants s3:DeleteObject is flagged", () => {
  const findings = findingsIn(
    'kind: Secret\nstringData:\n  policy: \'{"Action":["s3:PutObject","s3:DeleteObject"]}\'\n',
  );
  expect(findings).toEqual(["the S3 action s3:DeleteObject"]);
});

test("a document that grants a wildcard S3 write-all action is flagged", () => {
  const findings = findingsIn(
    'kind: Secret\nstringData:\n  policy: \'{"Action":["s3:*"]}\'\n',
  );
  expect(findings).toEqual(["the S3 action s3:*"]);
});

test("a document with a key name that holds an identity is flagged", () => {
  const findings = findingsIn(
    "kind: Secret\nstringData:\n  backup-identity: abc\n  AGE_SECRET_KEY: abc\n",
  );
  expect(findings).toEqual([
    "the key name backup-identity",
    "the key name AGE_SECRET_KEY",
  ]);
});

test("a write-only credential reference with its key names is not flagged", () => {
  const findings = findingsIn(
    "env:\n  - name: AWS_SECRET_ACCESS_KEY\n    valueFrom:\n      secretKeyRef:\n        name: kore-backup-target\n        key: AWS_SECRET_ACCESS_KEY\n  - name: storage\n    value: s3:PutObject\n",
  );
  expect(findings).toEqual([]);
});

const renders = async (): Promise<Array<[string, string]>> => [
  [
    "platform-config",
    renderPlatformConfig(await vpsRepository(true, copyFacts)),
  ],
  ["composition with backups", await chart(...backups)],
  [
    "composition with backups and role split",
    await chart(...backups, ...roleSplit),
  ],
  [
    "composition with backups, role split and service classes",
    await chart(...backups, ...roleSplit, ...serviceClassInstances),
  ],
  [
    "composition with backups and database routes",
    await chart(...databaseRoutes, ...backups, ...roleSplit),
  ],
];

test("with database-backups on the rendered platform-config and composition objects carry no age identity, no delete or write-all S3 action, and no key that holds an identity", async () => {
  const offending: string[] = [];
  let scanned = 0;
  for (const [render, stdout] of await renders()) {
    for (const document of documents(stdout)) {
      scanned += 1;
      for (const finding of findingsIn(document)) {
        offending.push(`${render}: ${describe(document)} holds ${finding}`);
      }
    }
  }
  expect(scanned).toBeGreaterThan(0);
  expect(offending).toEqual([]);
});
