import { loadRegistryCa } from "./registry-tls.js";
import { ensureRegistryForward, tailnetForwardApplies } from "./registry.js";
import { withRegistryClient, type RegistryClient } from "./registry-client.js";
import { loadRegistryCredential } from "./registry-auth.js";
import { featureEnabled, trustedSigners } from "../config/index.js";
import { beforeEach, expect, test, vi } from "vitest";
import { copyAndVerifyCandidate } from "./registry-copy.js";
import {
  digest,
  candidate,
  repository,
  destination,
  signatureTag,
  attestationTag,
  runnerFor,
  calls,
  client,
  credential,
  ca,
  signer,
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

test("crane trusts the private registry CA on every call it makes against the forward", async () => {
  const { runner, run } = runnerFor();

  await copyAndVerifyCandidate(repository, runner, candidate);

  const crane = run.mock.calls.filter(([command]) => command === "crane");
  expect(crane).toHaveLength(4);
  for (const [, , options] of crane) {
    expect(options?.env).toMatchObject({
      SSL_CERT_FILE: client.caFile,
      DOCKER_CONFIG: client.env.DOCKER_CONFIG,
    });
  }
});

test("a second copy of a digest the registry already holds copies nothing and still verifies it", async () => {
  const { runner, run } = runnerFor({ present: true });

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toEqual({ deployable: true, copied: false });
  expect(run.mock.calls.filter(([, args]) => args[0] === "copy")).toHaveLength(
    0,
  );
  expect(calls(run).filter((line) => line.startsWith("cosign"))).toHaveLength(
    4,
  );
});

test("a rerun after a partial failure copies only the missing signature and attestation tags, not the image", async () => {
  const { runner, run } = runnerFor({ present: true, tags: [signatureTag] });

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toEqual({ deployable: true, copied: true });
  expect(calls(run).filter((line) => line.startsWith("crane"))).toEqual([
    `crane digest ${destination}@${digest}`,
    `crane ls ${destination}`,
    `crane copy ${candidate.source}:${attestationTag} ${destination}:${attestationTag}`,
  ]);
});

test("a rerun after the run died right after the image copy copies both tags", async () => {
  const { runner, run } = runnerFor({ present: true, tags: [] });

  await copyAndVerifyCandidate(repository, runner, candidate);

  expect(calls(run).filter((line) => line.startsWith("crane copy"))).toEqual([
    `crane copy ${candidate.source}:${signatureTag} ${destination}:${signatureTag}`,
    `crane copy ${candidate.source}:${attestationTag} ${destination}:${attestationTag}`,
  ]);
});

test.each([
  "MANIFEST_UNKNOWN: manifest unknown",
  "GET https://127.0.0.1:30500/v2/kore/reference/manifests/x: manifest unknown",
])("a lookup that answers %s means the digest is absent", async (stderr) => {
  const { runner, run } = runnerFor({ lookupError: stderr });

  const verdict = await copyAndVerifyCandidate(repository, runner, candidate);

  expect(verdict).toEqual({ deployable: true, copied: true });
  expect(calls(run)).toContain(
    `crane copy ${candidate.source}@${digest} ${destination}@${digest}`,
  );
});

test.each([
  "tls: failed to verify certificate: x509: certificate signed by unknown authority",
  "UNAUTHORIZED: authentication required",
  "dial tcp 127.0.0.1:30500: connect: connection refused",
])(
  "a lookup that fails with %s propagates, and nothing is copied",
  async (stderr) => {
    const { runner, run } = runnerFor({ lookupError: stderr });

    await expect(
      copyAndVerifyCandidate(repository, runner, candidate),
    ).rejects.toThrow(stderr);

    expect(calls(run)).toEqual([`crane digest ${destination}@${digest}`]);
  },
);
