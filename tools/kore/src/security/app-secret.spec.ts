import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { withSecretsRedacted } from "../images/index.js";
import { writeAppSecret } from "./app-secret.js";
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
const entry = "canary/undercurrent/api-key";

function sopsRuns() {
  return fakeRunner((command) => (command === "sops" ? ciphertext : ""));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(withSecretsRedacted).mockImplementation(
    async (_secrets, operation) => await operation(),
  );
});

test("encrypts the value from stdin with the recipients of .sops.yaml, and passes the value only on stdin", async () => {
  const { runner, run } = sopsRuns();
  await writeAppSecret(repository, runner, {
    service: "undercurrent",
    entry,
    name: "api-key",
    value,
  });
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
      annotations: { "platform.kore.dev/entry": entry },
    },
    type: "Opaque",
    stringData: { value },
  });
  expect(args.join(" ")).not.toContain(value);
});

test("writes the ciphertext that sops printed into the environment's secrets file, and returns only the digest of the value", async () => {
  const { runner } = sopsRuns();
  const result = await writeAppSecret(repository, runner, {
    service: "undercurrent",
    entry,
    name: "api-key",
    value,
  });
  expect(result).toBe(digest);
  expect(writeFile).toHaveBeenCalledWith(
    "/repo/infra/environments/nonprod/secrets/api-key.enc.yaml",
    ciphertext,
    "utf8",
  );
});

test("the file that is written holds no clear value", async () => {
  const { runner } = sopsRuns();
  await writeAppSecret(repository, runner, {
    service: "undercurrent",
    entry,
    name: "api-key",
    value,
  });
  const written = vi.mocked(writeFile).mock.calls.map(([, text]) => text);
  expect(written.join("\n")).not.toContain(value);
});

test("never writes the value to a temporary file or to a log", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const { runner, run } = sopsRuns();
  await writeAppSecret(repository, runner, {
    service: "undercurrent",
    entry,
    name: "api-key",
    value,
  });
  expect(writeFile).toHaveBeenCalledTimes(1);
  expect(vi.mocked(writeFile).mock.calls[0]![0]).toBe(
    "/repo/infra/environments/nonprod/secrets/api-key.enc.yaml",
  );
  expect(JSON.stringify(run.mock.calls.map(([, args]) => args))).not.toContain(
    value,
  );
  expect(log).not.toHaveBeenCalledWith(expect.stringContaining(value));
  log.mockRestore();
});

test("registers the value for redaction while sops runs, so a sops failure cannot echo it", async () => {
  const { runner } = sopsRuns();
  await writeAppSecret(repository, runner, {
    service: "undercurrent",
    entry,
    name: "api-key",
    value,
  });
  expect(withSecretsRedacted).toHaveBeenCalledWith(
    [value],
    expect.any(Function),
  );
});

test("refuses an entry outside the path of its own Service, and writes nothing", async () => {
  const { runner, run } = sopsRuns();
  await expect(
    writeAppSecret(repository, runner, {
      service: "undercurrent",
      entry: "canary/other/api-key",
      name: "api-key",
      value,
    }),
  ).rejects.toThrow("canary/undercurrent/");
  expect(run).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});

test("refuses an entry that climbs out of its Service path with a dot-dot part", async () => {
  const { runner, run } = sopsRuns();
  await expect(
    writeAppSecret(repository, runner, {
      service: "undercurrent",
      entry: "canary/undercurrent/../billing/api-key",
      name: "api-key",
      value,
    }),
  ).rejects.toThrow('no empty, "." or ".." part');
  expect(run).not.toHaveBeenCalled();
});

test("refuses a Service that no Service record registers, and names the record to add", async () => {
  const { runner } = sopsRuns();
  await expect(
    writeAppSecret(repository, runner, {
      service: "missing",
      entry: "canary/missing/api-key",
      name: "api-key",
      value,
    }),
  ).rejects.toThrow("No Service record named `missing`");
});

test("refuses an empty value, and names stdin as where the value comes from", async () => {
  const { runner, run } = sopsRuns();
  await expect(
    writeAppSecret(repository, runner, {
      service: "undercurrent",
      entry,
      name: "api-key",
      value: "",
    }),
  ).rejects.toThrow("stdin");
  expect(run).not.toHaveBeenCalled();
});

test("refuses a name that is not a valid secret file name", async () => {
  const { runner, run } = sopsRuns();
  await expect(
    writeAppSecret(repository, runner, {
      service: "undercurrent",
      entry,
      name: "Api Key/../x",
      value,
    }),
  ).rejects.toThrow("--name must be lower-case");
  expect(run).not.toHaveBeenCalled();
});
