import { expect, test, vi } from "vitest";
import type { AppImageService } from "./app-image-lock.js";
import { checkAppImageCopy } from "./app-image-copy-check.js";
import { verifyAppImageService } from "./app-image-verify.js";
import type { CopyEnvironment } from "./image-copy-env.js";
import { fakeRunner } from "./images-support.js";
import { forwardAddress } from "./registry-name.js";

vi.mock("./app-image-verify.js");

const service = "undercurrent";
const source = "github.com/corekraft/undercurrent";
const subject = `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${"1".repeat(40)}`;
const commit = "0123456789abcdef0123456789abcdef01234567";

const copied: AppImageService = {
  commit,
  components: {
    frontend: {
      repository: `${forwardAddress}/corekraft/undercurrent/ui`,
      digest: `sha256:${"a".repeat(64)}`,
    },
    bff: {
      repository: `${forwardAddress}/corekraft/undercurrent/api`,
      digest: `sha256:${"b".repeat(64)}`,
    },
  },
};

const copy: CopyEnvironment = {
  env: { KORE_REGISTRY_USERNAME: "copy" },
  caFile: "/copy/ca.crt",
};

const verify = vi.mocked(verifyAppImageService);

function verifierCalls(...calls: [string, readonly string[]][]) {
  return async (runner: Parameters<typeof verifyAppImageService>[0]) => {
    for (const [command, args] of calls) {
      await runner.run(command, args, {});
    }
    return "ready" as const;
  };
}

test("resolves when the verifier reports ready", async () => {
  const { runner } = fakeRunner();
  verify.mockResolvedValueOnce("ready");

  await expect(
    checkAppImageCopy(
      runner,
      service,
      copied,
      { source, subjects: [subject] },
      copy,
    ),
  ).resolves.toBeUndefined();
});

test("calls the verifier once with the service, the copied entry, the source and the subjects", async () => {
  const { runner } = fakeRunner();
  verify.mockResolvedValueOnce("ready");

  await checkAppImageCopy(
    runner,
    service,
    copied,
    { source, subjects: [subject] },
    copy,
  );

  expect(verify).toHaveBeenCalledTimes(1);
  expect(verify).toHaveBeenCalledWith(
    expect.anything(),
    service,
    copied,
    source,
    [subject],
  );
});

test("rejects and names the service and the forward when the verifier reports absent", async () => {
  const { runner } = fakeRunner();
  verify.mockResolvedValueOnce("absent");

  const failure = checkAppImageCopy(
    runner,
    service,
    copied,
    { source, subjects: [subject] },
    copy,
  );

  await expect(failure).rejects.toThrow(new RegExp(service));
  await expect(failure).rejects.toThrow(
    new RegExp(forwardAddress.replace(/\./g, "\\.")),
  );
});

test("gives every cosign call the copy environment and the CA file last", async () => {
  const { runner, run } = fakeRunner();
  verify.mockImplementationOnce(
    verifierCalls(["cosign", ["verify", "--key", "k", "ref"]]),
  );

  await checkAppImageCopy(
    runner,
    service,
    copied,
    { source, subjects: [subject] },
    copy,
  );

  expect(run).toHaveBeenCalledWith(
    "cosign",
    ["verify", "--key", "k", "ref", "--registry-cacert", copy.caFile],
    expect.objectContaining({ env: copy.env }),
  );
});

test("gives every crane call the copy environment and keeps its arguments", async () => {
  const { runner, run } = fakeRunner();
  const craneArgs = ["digest", "127.0.0.1:30500/corekraft/undercurrent/ui"];
  verify.mockImplementationOnce(verifierCalls(["crane", craneArgs]));

  await checkAppImageCopy(
    runner,
    service,
    copied,
    { source, subjects: [subject] },
    copy,
  );

  expect(run).toHaveBeenCalledWith(
    "crane",
    craneArgs,
    expect.objectContaining({ env: copy.env }),
  );
  expect(run).not.toHaveBeenCalledWith(
    "crane",
    expect.arrayContaining([copy.caFile]),
    expect.anything(),
  );
});

test("names the service, the forward, the fix and the cause when the verifier throws an error", async () => {
  const { runner } = fakeRunner();
  const cause = new Error("bff failed the signature check");
  verify.mockRejectedValueOnce(cause);

  const failure = checkAppImageCopy(
    runner,
    service,
    copied,
    { source, subjects: [subject] },
    copy,
  );

  await expect(failure).rejects.toThrow(new RegExp(service));
  await expect(failure).rejects.toThrow(
    new RegExp(forwardAddress.replace(/\./g, "\\.")),
  );
  await expect(failure).rejects.toThrow("To fix: copy the locked images");
  await expect(failure).rejects.toThrow("bff failed the signature check");
  await expect(failure).rejects.toMatchObject({ cause });
});

test("rethrows a TypeError unchanged, without the copy fix", async () => {
  const { runner } = fakeRunner();
  const fault = new TypeError("cannot read properties of undefined");
  verify.mockRejectedValueOnce(fault);

  const failure = checkAppImageCopy(
    runner,
    service,
    copied,
    { source, subjects: [subject] },
    copy,
  );

  await expect(failure).rejects.toBe(fault);
  await expect(failure).rejects.not.toThrow("To fix: copy the locked images");
});

test("rethrows a spawn error with a code unchanged, without the copy fix", async () => {
  const { runner } = fakeRunner();
  const spawnError = Object.assign(new Error("spawn cosign ENOENT"), {
    code: "ENOENT",
  });
  verify.mockRejectedValueOnce(spawnError);

  const failure = checkAppImageCopy(
    runner,
    service,
    copied,
    { source, subjects: [subject] },
    copy,
  );

  await expect(failure).rejects.toBe(spawnError);
  await expect(failure).rejects.not.toThrow("To fix: copy the locked images");
});

test("rethrows the value unchanged when the verifier throws something that is not an error", async () => {
  const { runner } = fakeRunner();
  const thrown = { reason: "not an error" };
  verify.mockRejectedValueOnce(thrown);

  await expect(
    checkAppImageCopy(
      runner,
      service,
      copied,
      { source, subjects: [subject] },
      copy,
    ),
  ).rejects.toBe(thrown);
});
