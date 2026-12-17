import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { withSecretsRedacted } from "../images/index.js";
import { writeAppSecret, type AppSecretWrite } from "./app-secret.js";
import { fakeRepository, fakeRunner } from "./security-support.js";

vi.mock("node:fs/promises");
vi.mock("../images/index.js");

const value = "value-under-test";
const digest = createHash("sha256").update(value).digest("hex");
const ciphertext =
  "kind: Secret\nstringData:\n  value: ENC[AES256_GCM,data:aa,iv:bb,tag:cc,type:str]\n";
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
const sealedPath = "/repo/infra/environments/nonprod/secrets/api-key.enc.yaml";

function sops() {
  return fakeRunner((command) => (command === "sops" ? ciphertext : ""));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(withSecretsRedacted).mockImplementation(
    async (_secrets, operation) => await operation(),
  );
});

test("encrypts the value from stdin with sops and the recipients of .sops.yaml, and passes the value only on stdin", async () => {
  const { runner, run } = sops();
  await writeAppSecret(repository, runner, write);
  expect(run).toHaveBeenCalledTimes(1);
  const [command, args, options] = run.mock.calls[0]!;
  expect(command).toBe("sops");
  expect(args).toEqual([
    "--encrypt",
    "--input-type",
    "json",
    "--output-type",
    "yaml",
    "--filename-override",
    "infra/environments/nonprod/secrets/api-key.enc.yaml",
    "/dev/stdin",
  ]);
  expect(options).toMatchObject({ capture: true, cwd: "/repo" });
  expect(JSON.parse(options!.input!)).toEqual({
    apiVersion: "v1",
    kind: "Secret",
    metadata: {
      name: "api-key",
      annotations: { "platform.kore.dev/entry": write.entry },
    },
    type: "Opaque",
    stringData: { value },
  });
  expect(args.join(" ")).not.toContain(value);
});

test("writes only what sops printed into the environment's secrets file, and returns the digest of the value", async () => {
  const { runner } = sops();
  expect(await writeAppSecret(repository, runner, write)).toBe(digest);
  expect(writeFile).toHaveBeenCalledTimes(1);
  expect(writeFile).toHaveBeenCalledWith(sealedPath, ciphertext, "utf8");
  expect(String(vi.mocked(writeFile).mock.calls[0]![1])).not.toContain(value);
});

test("never writes the value to a temporary file or to a log", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const { runner, run } = sops();
  await writeAppSecret(repository, runner, write);
  expect(vi.mocked(writeFile).mock.calls.map(([path]) => path)).toEqual([
    sealedPath,
  ]);
  expect(JSON.stringify(run.mock.calls.map(([, args]) => args))).not.toContain(
    value,
  );
  expect(log).not.toHaveBeenCalled();
  log.mockRestore();
});

test("registers the value for redaction while sops runs, so a sops failure cannot echo it", async () => {
  await writeAppSecret(repository, sops().runner, write);
  expect(withSecretsRedacted).toHaveBeenCalledWith(
    [value],
    expect.any(Function),
  );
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
  const { runner, run } = sops();
  await expect(
    writeAppSecret(repository, runner, { ...write, ...override }),
  ).rejects.toThrow(message);
  expect(run).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});
