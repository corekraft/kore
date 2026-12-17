import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { assertCurrentCertificate } from "../src/security/app-secret-certificate.js";

const run = promisify(execFile);
const day = 24 * 60 * 60 * 1000;
const path = "infra/environments/nonprod/sealed-secrets-cert.pem";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "app-secret-certificate-"));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

async function makeCertificate(days: number): Promise<string> {
  const out = join(folder, "cert.pem");
  await run("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    String(days),
    "-subj",
    "/CN=kore-test-controller",
    "-keyout",
    join(folder, "key.pem"),
    "-out",
    out,
  ]);
  return await readFile(out, "utf8");
}

test("accepts a certificate made in the test while it is still current", async () => {
  const pem = await makeCertificate(30);
  expect(() => assertCurrentCertificate(pem, path, new Date())).not.toThrow();
});

test("refuses a certificate made in the test once its notAfter has passed, and names the file to export again", async () => {
  const pem = await makeCertificate(1);
  const threeDaysLater = new Date(Date.now() + 3 * day);
  expect(() => assertCurrentCertificate(pem, path, threeDaysLater)).toThrow(
    `the controller certificate at ${path} expired`,
  );
});
