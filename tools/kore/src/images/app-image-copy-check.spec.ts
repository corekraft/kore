import { expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import type { AppImageService } from "./app-image-lock.js";
import { checkAppImageCopy } from "./app-image-copy-check.js";
import type { CopyEnvironment } from "./image-copy-env.js";
import { forwardAddress } from "./registry-name.js";

type Reply = string | Error | undefined;
type Reject = (command: string, args: readonly string[]) => Reply;

const service = "undercurrent";
const source = "github.com/corekraft/undercurrent";
const commit = "0123456789abcdef0123456789abcdef01234567";
const platformCommit = "1".repeat(40);
const subject = `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${platformCommit}`;
const attestationVerbs = [
  "verify",
  "verify-attestation urn:kore:eval-result:v1",
  "verify-attestation urn:kore:flags-manifest:v1",
  "verify-attestation urn:kore:migration-plan:v1",
];
const unknownManifest = "MANIFEST_UNKNOWN: manifest unknown";

const frontendReference = `${forwardAddress}/corekraft/undercurrent/ui@sha256:${"a".repeat(64)}`;
const bffReference = `${forwardAddress}/corekraft/undercurrent/api@sha256:${"b".repeat(64)}`;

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

function fakeRunner(reject: Reject = () => undefined) {
  const run = vi.fn<Runner["run"]>(async (command, args) => {
    const reply = reject(command, args);
    if (reply instanceof Error) {
      throw reply;
    }
    if (reply !== undefined) {
      throw new CommandError(command, args, {
        stdout: "",
        stderr: reply,
        code: 1,
      });
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  return { runner: { run } satisfies Runner, run };
}

function check(runner: Runner) {
  return checkAppImageCopy(
    runner,
    service,
    copied,
    { source, subjects: [subject] },
    copy,
  );
}

function cosignVerbsFor(
  run: ReturnType<typeof fakeRunner>["run"],
  reference: string,
): string[] {
  return run.mock.calls
    .filter(
      ([command, args]) => command === "cosign" && args.includes(reference),
    )
    .map(([, args]) =>
      args[0] === "verify-attestation"
        ? `verify-attestation ${args[2]}`
        : String(args[0]),
    );
}

test("gives every cosign call the copy environment and the CA file last", async () => {
  const { runner, run } = fakeRunner();

  await check(runner);

  const cosign = run.mock.calls.filter(([command]) => command === "cosign");
  expect(cosign).toHaveLength(8);
  for (const [, args, options] of cosign) {
    expect(args.slice(-2)).toEqual(["--registry-cacert", copy.caFile]);
    expect(options?.env).toEqual(copy.env);
  }
});

test("checks each digest with one signature and three attestations at the forward", async () => {
  const { runner, run } = fakeRunner();

  await check(runner);

  expect(cosignVerbsFor(run, frontendReference)).toEqual(attestationVerbs);
  expect(cosignVerbsFor(run, bffReference)).toEqual(attestationVerbs);
});

test("names the trusted subject in every cosign check", async () => {
  const { runner, run } = fakeRunner();

  await check(runner);

  const cosign = run.mock.calls.filter(([command]) => command === "cosign");
  for (const [, args] of cosign) {
    expect(args).toContain(subject);
  }
});

test("gives no crane call the CA file", async () => {
  const { runner, run } = fakeRunner();

  await check(runner);

  const crane = run.mock.calls.filter(([command]) => command === "crane");
  expect(crane.length).toBeGreaterThan(0);
  for (const [, args, options] of crane) {
    expect(args).not.toContain(copy.caFile);
    expect(args).not.toContain("--registry-cacert");
    expect(options?.env).toEqual(copy.env);
  }
});

test("rejects and names bff when a bff attestation fails", async () => {
  const { runner } = fakeRunner((command, args) =>
    command === "cosign" &&
    args[0] === "verify-attestation" &&
    args.includes(bffReference)
      ? "no matching attestations"
      : undefined,
  );

  await expect(check(runner)).rejects.toThrow(/bff/);
});

test("rejects and names the service and the forward when no digest is at the target", async () => {
  const { runner } = fakeRunner((command) =>
    command === "crane" ? unknownManifest : undefined,
  );

  const failure = check(runner);

  await expect(failure).rejects.toThrow(new RegExp(service));
  await expect(failure).rejects.toThrow(
    new RegExp(forwardAddress.replace(/\./g, "\\.")),
  );
});
