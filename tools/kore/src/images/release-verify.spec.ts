import { beforeEach, expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { integrationFailureOf } from "./release-mark.js";
import { verifyRelease } from "./release-verify.js";

vi.mock("./release-mark.js");

beforeEach(() => {
  vi.resetAllMocks();
});

const subject =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";
const otherSubject =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.4";
const issuer = "https://token.actions.githubusercontent.com";
const frontendDigest = `sha256:${"a".repeat(64)}`;
const bffDigest = `sha256:${"b".repeat(64)}`;
const frontendAttestation = `ghcr.io/corekraft/undercurrent/frontend@sha256:${"c".repeat(64)}`;
const bffAttestation = `ghcr.io/corekraft/undercurrent/bff@sha256:${"d".repeat(64)}`;
const frontendReference = `ghcr.io/corekraft/undercurrent/frontend@${frontendDigest}`;
const bffReference = `ghcr.io/corekraft/undercurrent/bff@${bffDigest}`;
const file = "infra/environments/local/services/undercurrent.release.json";

type Reject = (command: string, args: readonly string[]) => string | undefined;

function fakeRunner(reject: Reject = () => undefined) {
  const run = vi.fn<Runner["run"]>(async (command, args) => {
    const stderr = reject(command, args);
    if (stderr !== undefined) {
      throw new CommandError(command, args, { stdout: "", stderr, code: 1 });
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  return { runner: { run } satisfies Runner, run };
}

function release(
  overrides: Record<string, Record<string, unknown>> = {},
): unknown {
  return {
    metadata: { name: "undercurrent" },
    spec: {
      components: {
        frontend: {
          digest: frontendDigest,
          attestation: frontendAttestation,
          rejected: [],
          ...overrides["frontend"],
        },
        bff: {
          digest: bffDigest,
          attestation: bffAttestation,
          rejected: [],
          ...overrides["bff"],
        },
      },
    },
  };
}

function signatureFails(reference: string, stderr: string): Reject {
  return (command, args) =>
    command === "cosign" && args.includes(reference) ? stderr : undefined;
}

test("a good component verifies once against the trusted subject and reports ok", async () => {
  const { runner, run } = fakeRunner();

  const results = await verifyRelease(runner, release(), [subject], file);

  expect(results).toEqual([
    {
      component: "undercurrent/frontend",
      digest: frontendDigest,
      ok: true,
      line: `ok undercurrent/frontend ${frontendDigest} signed by ${subject}`,
    },
    {
      component: "undercurrent/bff",
      digest: bffDigest,
      ok: true,
      line: `ok undercurrent/bff ${bffDigest} signed by ${subject}`,
    },
  ]);
  expect(run).toHaveBeenCalledWith("cosign", [
    "verify",
    "--certificate-identity",
    subject,
    "--certificate-oidc-issuer",
    issuer,
    frontendReference,
  ]);
  expect(run).toHaveBeenCalledWith("crane", ["digest", frontendAttestation]);
});

test("a bad signature fails that component, names the cosign cause, and leaves the other component ok", async () => {
  const { runner } = fakeRunner(
    signatureFails(frontendReference, "no matching signatures"),
  );

  const results = await verifyRelease(runner, release(), [subject], file);

  expect(results.map((result) => result.ok)).toEqual([false, true]);
  expect(results[0]?.line).toBe(
    `fail undercurrent/frontend ${frontendDigest}: bad signature for subject ${subject}: no matching signatures. To fix: sign the digest with the release workflow, or put the digest of a signed release in ${file}`,
  );
});

test("a signature that matches any one trusted subject passes", async () => {
  const { runner } = fakeRunner((command, args) =>
    command === "cosign" && args.includes(subject)
      ? "no matching signatures"
      : undefined,
  );

  const results = await verifyRelease(
    runner,
    release(),
    [subject, otherSubject],
    file,
  );

  expect(results.map((result) => result.ok)).toEqual([true, true]);
  expect(results[0]?.line).toBe(
    `ok undercurrent/frontend ${frontendDigest} signed by ${otherSubject}`,
  );
});

test("a rejected digest fails with its cause and runs no cosign check for it", async () => {
  const { runner, run } = fakeRunner();

  const results = await verifyRelease(
    runner,
    release({ frontend: { rejected: [frontendDigest] } }),
    [subject],
    file,
  );

  expect(results[0]?.ok).toBe(false);
  expect(results[0]?.line).toBe(
    `fail undercurrent/frontend ${frontendDigest}: rejected digest, it is in the rejected list of ${file}. To fix: put the digest of a release that is not rejected in ${file}`,
  );
  const checked = run.mock.calls.flatMap(([, args]) => args);
  expect(checked).not.toContain(frontendReference);
  expect(checked).toContain(bffReference);
});

test("a component with no attestation reference fails with the missing attestation cause and runs no check for it", async () => {
  const { runner, run } = fakeRunner();

  const results = await verifyRelease(
    runner,
    release({ bff: { attestation: undefined } }),
    [subject],
    file,
  );

  expect(results[1]?.ok).toBe(false);
  expect(results[1]?.line).toBe(
    `fail undercurrent/bff ${bffDigest}: missing attestation, spec.components.bff.attestation is not set in ${file}. To fix: set it to the ghcr.io reference of the attestation of the digest`,
  );
  expect(run.mock.calls.flatMap(([, args]) => args)).not.toContain(
    bffReference,
  );
});

test("an attestation reference that the registry does not hold fails with the missing attestation cause", async () => {
  const { runner } = fakeRunner((command, args) =>
    command === "crane" && args.includes(bffAttestation)
      ? "MANIFEST_UNKNOWN: manifest unknown"
      : undefined,
  );

  const results = await verifyRelease(runner, release(), [subject], file);

  expect(results[1]?.ok).toBe(false);
  expect(results[1]?.line).toBe(
    `fail undercurrent/bff ${bffDigest}: missing attestation, ${bffAttestation} is not readable in the registry: MANIFEST_UNKNOWN: manifest unknown. To fix: publish the attestation of the digest, or correct spec.components.bff.attestation in ${file}`,
  );
});

test("a release with no trusted subject fails every component and names the overlay setting", async () => {
  const { runner, run } = fakeRunner();

  const results = await verifyRelease(runner, release(), [], file);

  expect(results.map((result) => result.ok)).toEqual([false, false]);
  expect(results[0]?.line).toBe(
    `fail undercurrent/frontend ${frontendDigest}: no trusted subject, trust.subjects is empty for the environment. To fix: set a keyless trust.subjects in the kore-image-policy values of the environment overlay`,
  );
  expect(run).not.toHaveBeenCalled();
});

test("a release file that is not a ServiceRelease is refused with the file named", async () => {
  const { runner } = fakeRunner();

  await expect(
    verifyRelease(runner, { metadata: {} }, [subject], file),
  ).rejects.toThrow(
    `${file}: metadata.name must name the service. To fix: give the release file a metadata.name, then rerun kore images verify-release`,
  );
});

test("an unexpected runner error is rethrown, not reported as a bad signature", async () => {
  const run = vi.fn<Runner["run"]>(async () => {
    throw new TypeError("boom");
  });

  await expect(
    verifyRelease({ run }, release(), [subject], file),
  ).rejects.toThrow("boom");
});

const markCause = `integration failed for release v1.2.3 of corekraft/kore, failed run https://github.com/corekraft/kore/actions/runs/42. To fix: deploy a release whose integration passed, or fix main, release again and deploy that release`;

test("a signed component of a marked release fails with the mark cause while the flag is on", async () => {
  const { runner } = fakeRunner();
  vi.mocked(integrationFailureOf).mockResolvedValue(markCause);

  const results = await verifyRelease(runner, release(), [subject], file, true);

  expect(integrationFailureOf).toHaveBeenCalledWith(runner, subject);
  expect(results.map((result) => result.ok)).toEqual([false, false]);
  expect(results[0]?.line).toBe(
    `fail undercurrent/frontend ${frontendDigest}: ${markCause}`,
  );
});

test("an unmarked release still passes while the flag is on", async () => {
  const { runner } = fakeRunner();
  vi.mocked(integrationFailureOf).mockResolvedValue(undefined);

  const results = await verifyRelease(runner, release(), [subject], file, true);

  expect(results.map((result) => result.ok)).toEqual([true, true]);
});

test("a marked release passes while the flag is off, and the mark is never read", async () => {
  const { runner } = fakeRunner();
  vi.mocked(integrationFailureOf).mockResolvedValue(markCause);

  const results = await verifyRelease(runner, release(), [subject], file);

  expect(results.map((result) => result.ok)).toEqual([true, true]);
  expect(integrationFailureOf).not.toHaveBeenCalled();
});
