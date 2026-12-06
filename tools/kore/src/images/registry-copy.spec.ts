import { loadRegistryCa } from "./registry-tls.js";
import { loadRegistryCredential } from "./registry-auth.js";
import { beforeEach, expect, test, vi } from "vitest";
import {
  featureEnabled,
  registryTailnetForwardFlag,
  trustedSigners,
} from "../config/index.js";
import { withRegistryClient, type RegistryClient } from "./registry-client.js";
import { forwardAddress } from "./registry-name.js";
import { copyAndVerifyCandidate } from "./registry-copy.js";
import { ensureRegistryForward, tailnetForwardApplies } from "./registry.js";
import {
  digest,
  candidate,
  repository,
  destination,
  signatureTag,
  attestationTag,
  referrersTag,
  attestationTypes,
  verifyIdentity,
  runnerFor,
  calls,
  credential,
  ca,
  client,
  signer,
  type Reject,
} from "./registry-copy.fixtures.js";

vi.mock("../config/index.js");
vi.mock("./registry-auth.js");
vi.mock("./registry-client.js");
vi.mock("./registry.js");
vi.mock("./registry-tls.js");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(trustedSigners).mockReturnValue([signer]);
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(tailnetForwardApplies).mockReturnValue(true);
  vi.mocked(ensureRegistryForward).mockResolvedValue(undefined);
  vi.mocked(loadRegistryCredential).mockResolvedValue(credential);
  vi.mocked(loadRegistryCa).mockResolvedValue(ca);
  vi.mocked(withRegistryClient).mockImplementation(
    async <T>(
      _credential: unknown,
      _ca: unknown,
      action: (client: RegistryClient) => Promise<T>,
    ) => action(client),
  );
});

test("a candidate is copied by digest with its legacy and referrers artifact tags, then its signature and each attestation are verified on the forward", async () => {
  const { runner, run } = runnerFor();

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toEqual({ deployable: true, copied: true });
  expect(calls(run)).toEqual([
    `crane digest ${destination}@${digest}`,
    `crane copy ${candidate.source}@${digest} ${destination}@${digest}`,
    `crane copy ${candidate.source}:${signatureTag} ${destination}:${signatureTag}`,
    `crane copy ${candidate.source}:${attestationTag} ${destination}:${attestationTag}`,
    `crane copy ${candidate.source}:${referrersTag} ${destination}:${referrersTag}`,
    `cosign verify ${verifyIdentity.join(" ")} ${destination}@${digest}`,
    ...attestationTypes.map(
      (type) =>
        `cosign verify-attestation --type ${type} ${verifyIdentity.join(" ")} ${destination}@${digest}`,
    ),
  ]);
});

test("the copy and the verify run only on the forward address, with the registry credential scoped to it", async () => {
  const { runner } = runnerFor();

  await copyAndVerifyCandidate(repository, runner, candidate);

  expect(ensureRegistryForward).toHaveBeenCalledWith(repository, runner);
  expect(withRegistryClient).toHaveBeenCalledTimes(2);
  for (const [, , , address, options] of vi.mocked(withRegistryClient).mock
    .calls) {
    expect(address).toBe(forwardAddress);
    expect(options).toEqual({ onlyAddress: true });
  }
});

test("no call resolves a tag: every digest lookup names a digest, and the only tags copied are the signature and attestation tags of that digest", async () => {
  const { runner, run } = runnerFor();

  await copyAndVerifyCandidate(repository, runner, candidate);

  const lookups = run.mock.calls.filter(([, args]) => args[0] === "digest");
  expect(lookups).not.toHaveLength(0);
  for (const [, args] of lookups) {
    expect(args[1]).toMatch(/@sha256:[0-9a-f]{64}$/);
  }
  const copied = run.mock.calls
    .filter(([command, args]) => command === "crane" && args[0] === "copy")
    .flatMap(([, args]) => args.slice(1))
    .filter((reference) => !reference.includes("@"));
  expect(copied).toHaveLength(6);
  expect(
    copied.every((reference) =>
      /:sha256-[0-9a-f]{64}(\.sig|\.att)?$/.test(reference),
    ),
  ).toBe(true);
});

test("a signature that fails to verify is a named failure, and the candidate is not deployable", async () => {
  const { runner } = runnerFor({
    reject: (command, args) =>
      command === "cosign" && args[0] === "verify"
        ? "no matching signatures"
        : undefined,
  });

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toMatchObject({ deployable: false, copied: true });
  expect(verdict).toMatchObject({
    failures: [expect.stringContaining("signature: ")],
  });
});

test("an attestation that fails to verify is a named failure, and the other two attestations still run", async () => {
  const { runner, run } = runnerFor({
    reject: (command, args) =>
      command === "cosign" &&
      args[0] === "verify-attestation" &&
      args[2] === "urn:kore:eval-result:v1"
        ? "no matching attestations"
        : undefined,
  });

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toMatchObject({ deployable: false, copied: true });
  expect(verdict).toMatchObject({
    failures: [
      expect.stringContaining("attestation urn:kore:eval-result:v1: "),
    ],
  });
  expect(
    calls(run).filter((line) => line.startsWith("cosign verify-attestation")),
  ).toHaveLength(3);
});

test("a copy of the image that fails is not deployable, and nothing is verified", async () => {
  const { runner, run } = runnerFor({
    reject: (command, args) =>
      command === "crane" && args[0] === "copy" && args[1]?.includes("@")
        ? "denied: the requested access to the resource is denied"
        : undefined,
  });

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toMatchObject({ deployable: false, copied: false });
  expect(verdict).toMatchObject({
    failures: [expect.stringContaining(`copy ${digest} from`)],
  });
  expect(calls(run).some((line) => line.startsWith("cosign"))).toBe(false);
});

test("with the registry tailnet forward not applying, nothing is copied and the error names the flag", async () => {
  vi.mocked(tailnetForwardApplies).mockReturnValue(false);
  const { runner, run } = runnerFor();

  await expect(
    copyAndVerifyCandidate(repository, runner, candidate),
  ).rejects.toThrow(/registry-tailnet-forward/);

  expect(run).not.toHaveBeenCalled();
});

test("with registry-tailnet-forward off in the environment, nothing is copied and the error names the flag", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const { runner, run } = runnerFor();

  await expect(
    copyAndVerifyCandidate(repository, runner, candidate),
  ).rejects.toThrow(/registry-tailnet-forward/);

  expect(featureEnabled).toHaveBeenCalledWith(
    repository.environment,
    registryTailnetForwardFlag,
  );
  expect(run).not.toHaveBeenCalled();
});

test("with registry-tailnet-forward off when the copy reads it, nothing is copied even though the forward started", async () => {
  vi.mocked(featureEnabled)
    .mockReturnValueOnce(true)
    .mockReturnValueOnce(false);
  const { runner, run } = runnerFor();

  await expect(
    copyAndVerifyCandidate(repository, runner, candidate),
  ).rejects.toThrow(/registry-tailnet-forward.*harness flag activate/);

  expect(calls(run).some((line) => line.startsWith("crane copy"))).toBe(false);
  expect(calls(run).some((line) => line.startsWith("cosign"))).toBe(false);
});

test("with the forward not answering, nothing is copied and the error names the forward and how to bring it up", async () => {
  vi.mocked(ensureRegistryForward).mockRejectedValue(
    new Error(
      "local OCI registry port-forward did not become ready on 127.0.0.1:30500",
    ),
  );
  const { runner, run } = runnerFor();

  await expect(
    copyAndVerifyCandidate(repository, runner, candidate),
  ).rejects.toThrow(
    /port-forward[\s\S]*127\.0\.0\.1:30500[\s\S]*kubectl --context kore-vps --namespace kore-registry get pods/,
  );

  expect(run).not.toHaveBeenCalled();
});

test("a candidate signed by an identity the environment does not trust is refused before any call", async () => {
  vi.mocked(trustedSigners).mockReturnValue([
    "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.0.0",
  ]);
  const { runner, run } = runnerFor();

  await expect(
    copyAndVerifyCandidate(repository, runner, candidate),
  ).rejects.toThrow(/not trusted by environment vps/);

  expect(run).not.toHaveBeenCalled();
  expect(ensureRegistryForward).not.toHaveBeenCalled();
});

test("a digest that is not a sha256 digest is refused before any call, so a tag is never copied", async () => {
  const { runner, run } = runnerFor();

  await expect(
    copyAndVerifyCandidate(repository, runner, {
      ...candidate,
      digest: "latest",
    }),
  ).rejects.toThrow(/not a sha256 digest/);

  expect(run).not.toHaveBeenCalled();
});

test("an error that is not a failed command propagates instead of becoming a verdict", async () => {
  const { runner } = runnerFor({
    reject: (command, args) =>
      command === "crane" && args[0] === "copy"
        ? new TypeError("runner misconfigured")
        : undefined,
  });

  await expect(
    copyAndVerifyCandidate(repository, runner, candidate),
  ).rejects.toThrow(TypeError);
});

function tagCopies(tags: string[], stderr: string): Reject {
  return (command, args) =>
    command === "crane" &&
    args[0] === "copy" &&
    tags.some((tag) => args[1] === `${candidate.source}:${tag}`)
      ? stderr
      : undefined;
}

test("an image with only its legacy signature and attestation tags is copied and deployable", async () => {
  const { runner, run } = runnerFor({
    reject: tagCopies([referrersTag], "MANIFEST_UNKNOWN: manifest unknown"),
  });

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toEqual({ deployable: true, copied: true });
  expect(calls(run)).toEqual(
    expect.arrayContaining([
      `crane copy ${candidate.source}:${signatureTag} ${destination}:${signatureTag}`,
      `crane copy ${candidate.source}:${attestationTag} ${destination}:${attestationTag}`,
    ]),
  );
});

test("an image with only its referrers artifact tag is copied and deployable", async () => {
  const { runner } = runnerFor({
    reject: tagCopies(
      [signatureTag, attestationTag],
      "MANIFEST_UNKNOWN: manifest unknown",
    ),
  });

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toEqual({ deployable: true, copied: true });
});

test("an image with none of its three artifact tags at the source is a named failure that lists them", async () => {
  const { runner, run } = runnerFor({
    reject: tagCopies(
      [signatureTag, attestationTag, referrersTag],
      "MANIFEST_UNKNOWN: manifest unknown",
    ),
  });

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toMatchObject({ deployable: false, copied: true });
  expect(verdict).toMatchObject({
    failures: [
      expect.stringContaining(
        `none of ${signatureTag}, ${attestationTag}, ${referrersTag}`,
      ),
    ],
  });
  expect(
    calls(run).filter((line) => line.startsWith("crane copy")),
  ).toHaveLength(4);
});

test("an artifact lookup that fails with something other than not-found is a named failure, and the candidate is not deployable even when verify passes", async () => {
  const { runner } = runnerFor({
    reject: (command, args) =>
      command === "crane" &&
      args[0] === "copy" &&
      args[1] === `${candidate.source}:${signatureTag}`
        ? "UNAUTHORIZED: authentication required"
        : undefined,
  });

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toMatchObject({ deployable: false, copied: true });
  expect(verdict).toMatchObject({
    failures: [expect.stringContaining(`copy ${signatureTag} from`)],
  });
});

test("a stale referrers tag already on the target is copied again", async () => {
  const { runner, run } = runnerFor({ present: true });

  await copyAndVerifyCandidate(repository, runner, candidate);

  expect(calls(run)).toContain(
    `crane copy ${candidate.source}:${referrersTag} ${destination}:${referrersTag}`,
  );
});
