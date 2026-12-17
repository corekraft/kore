import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { withSecretsRedacted } from "../images/index.js";
import { assertCurrentCertificate } from "./app-secret-certificate.js";
import { writeAppSecret, type AppSecretWrite } from "./app-secret.js";
import { fakeRepository, fakeRunner } from "./security-support.js";

vi.mock("node:fs/promises");
vi.mock("../images/index.js");
vi.mock("./app-secret-certificate.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./app-secret-certificate.js")>()),
  assertCurrentCertificate: vi.fn(),
}));

const value = "value-under-test";
const secretPath = "infra/environments/nonprod/secrets/api-key.enc.yaml";
const sealedPath = "infra/environments/nonprod/sealed/external/api-key.yaml";
const certificatePath = "infra/environments/nonprod/sealed-secrets-cert.pem";
const sopsCiphertext =
  "kind: Secret\nstringData:\n  value: ENC[AES256_GCM,data:aa,iv:bb,tag:cc,type:str]\n";
const sealedCiphertext =
  "apiVersion: bitnami.com/v1alpha1\nkind: SealedSecret\nmetadata:\n  name: api-key\n  namespace: external\n";
const certificatePem =
  "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n";
const repository = {
  ...fakeRepository({ name: "nonprod" }),
  serviceRecords: [{ name: "undercurrent", organization: "canary" }],
} as Repository;
const write: AppSecretWrite = {
  service: "undercurrent",
  entry: "canary/undercurrent/api-key",
  name: "api-key",
  value,
};

function sealingRunner() {
  return fakeRunner((command) => {
    if (command === "sops") {
      return sopsCiphertext;
    }
    if (command === "kubeseal") {
      return sealedCiphertext;
    }
    return "";
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readFile).mockResolvedValue(certificatePem);
  vi.mocked(withSecretsRedacted).mockImplementation(
    async (_secrets, operation) => await operation(),
  );
});

test("encrypts the value from stdin with sops, as before, and passes the value only on stdin", async () => {
  const { runner, run } = sealingRunner();
  await writeAppSecret(repository, runner, write);
  const [command, args, options] = run.mock.calls[0]!;
  expect(command).toBe("sops");
  expect(args).toEqual([
    "--encrypt",
    "--input-type",
    "json",
    "--output-type",
    "yaml",
    "--filename-override",
    secretPath,
    "/dev/stdin",
  ]);
  expect(options).toMatchObject({ capture: true, cwd: "/repo" });
  expect(JSON.parse(options!.input!)).toEqual({
    apiVersion: "v1",
    kind: "Secret",
    metadata: {
      name: "api-key",
      annotations: { "platform.kore.dev/entry": "canary/undercurrent/api-key" },
    },
    type: "Opaque",
    stringData: { value },
  });
  expect(args.join(" ")).not.toContain(value);
});

test("seals the same value offline with the controller certificate of its environment, in the external namespace, with strict scope", async () => {
  const { runner, run } = sealingRunner();
  await writeAppSecret(repository, runner, write);
  const kubeseal = run.mock.calls.find(([command]) => command === "kubeseal")!;
  const [command, args, options] = kubeseal;
  expect(command).toBe("kubeseal");
  expect(args).toEqual([
    "--cert",
    "/repo/infra/environments/nonprod/sealed-secrets-cert.pem",
    "--scope",
    "strict",
    "--namespace",
    "external",
    "--name",
    "api-key",
    "--format",
    "yaml",
  ]);
  expect(options).toMatchObject({ capture: true, cwd: "/repo" });
  expect(JSON.parse(options!.input!).metadata.namespace).toBe("external");
  expect(JSON.parse(options!.input!).stringData).toEqual({ value });
  expect(args.join(" ")).not.toContain(value);
});

test("refuses to seal unless the controller certificate of its environment is current", async () => {
  vi.mocked(assertCurrentCertificate).mockImplementationOnce(() => {
    throw new Error("the controller certificate at x expired");
  });
  const { runner, run } = sealingRunner();
  await expect(writeAppSecret(repository, runner, write)).rejects.toThrow(
    "expired",
  );
  expect(assertCurrentCertificate).toHaveBeenCalledWith(
    certificatePem,
    certificatePath,
    expect.any(Date),
  );
  expect(run).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});

test("names the certificate file to export when it is missing, and seals nothing", async () => {
  vi.mocked(readFile).mockRejectedValueOnce(
    Object.assign(new Error("ENOENT"), { code: "ENOENT" }),
  );
  const { runner, run } = sealingRunner();
  await expect(writeAppSecret(repository, runner, write)).rejects.toThrow(
    `No controller certificate at ${certificatePath}`,
  );
  expect(run).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});

test("writes the sops file and the SealedSecret, and returns both paths and the SHA-256 of each ciphertext file, never a digest of the value", async () => {
  const { runner } = sealingRunner();
  expect(await writeAppSecret(repository, runner, write)).toEqual({
    secretPath: secretPath,
    secretSha256: createHash("sha256").update(sopsCiphertext).digest("hex"),
    sealedPath,
    sealedSha256: createHash("sha256").update(sealedCiphertext).digest("hex"),
  });
  expect(writeFile).toHaveBeenCalledTimes(2);
  expect(writeFile).toHaveBeenCalledWith(
    "/repo/infra/environments/nonprod/secrets/api-key.enc.yaml",
    sopsCiphertext,
    "utf8",
  );
  expect(writeFile).toHaveBeenCalledWith(
    "/repo/infra/environments/nonprod/sealed/external/api-key.yaml",
    sealedCiphertext,
    "utf8",
  );
});

test("never writes the value to a temporary file or to a log", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const { runner, run } = sealingRunner();
  await writeAppSecret(repository, runner, write);
  expect(JSON.stringify(run.mock.calls.map(([, args]) => args))).not.toContain(
    value,
  );
  expect(log).not.toHaveBeenCalled();
  log.mockRestore();
});

test("registers the value for redaction while sops and kubeseal run, so a failure cannot echo it", async () => {
  await writeAppSecret(repository, sealingRunner().runner, write);
  expect(withSecretsRedacted).toHaveBeenCalledWith(
    [value],
    expect.any(Function),
  );
  expect(vi.mocked(withSecretsRedacted).mock.calls.length).toBe(2);
});

test.each([
  [
    "an entry outside its own Service",
    { entry: "canary/other/api-key" },
    "must sit under the path of its own Service, canary/undercurrent/",
  ],
  [
    "an entry with a dot-dot part",
    { entry: "canary/undercurrent/../billing/api-key" },
    'no empty, "." or ".." part',
  ],
  [
    "a Service with no record",
    { service: "missing" },
    "No Service record named `missing`",
  ],
  ["an empty value", { value: "" }, "read from stdin is empty"],
  [
    "a name that is not a file name",
    { name: "Api Key/../x" },
    "--name must be lower-case",
  ],
])("refuses %s, and writes nothing", async (_case, override, message) => {
  const { runner, run } = sealingRunner();
  await expect(
    writeAppSecret(repository, runner, { ...write, ...override }),
  ).rejects.toThrow(message);
  expect(run).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});
