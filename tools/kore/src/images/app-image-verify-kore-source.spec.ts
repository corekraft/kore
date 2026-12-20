import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import type { AppImageService } from "./app-image-lock.js";
import { verifyAppImageService } from "./app-image-verify.js";

const service = "undercurrent";
const koreSource = "github.com/corekraft/kore";
const koreBuiltCommit = "25ce6d43d005614d6383414c423ccf8432c5b383";
const subject = `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${"1".repeat(40)}`;
const frontendDigest =
  "sha256:1113a1b6f865bf73ed035198d50a8529ce871a67dc74a9f7adbe30613829e396";
const bffDigest =
  "sha256:84b792724c8771d1c23f7c342460452ca2b421df2b6167729f7cf1939c337635";

const koreBuilt: AppImageService = {
  commit: koreBuiltCommit,
  components: {
    frontend: {
      repository: "ghcr.io/corekraft/undercurrent/frontend",
      digest: frontendDigest,
    },
    bff: {
      repository: "ghcr.io/corekraft/undercurrent/bff",
      digest: bffDigest,
    },
  },
};

function fakeRunner() {
  const run = vi.fn<Runner["run"]>(async () => ({
    stdout: "",
    stderr: "",
    code: 0,
  }));
  return { runner: { run } satisfies Runner, run };
}

function flagOf(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

test("accepts the Kore-built digests of a record whose source is corekraft/kore", async () => {
  const { runner, run } = fakeRunner();

  await expect(
    verifyAppImageService(runner, service, koreBuilt, koreSource, [subject]),
  ).resolves.toBe("ready");

  expect(run.mock.calls).toContainEqual([
    "crane",
    ["digest", `ghcr.io/corekraft/undercurrent/frontend@${frontendDigest}`],
  ]);
  expect(run.mock.calls).toContainEqual([
    "crane",
    ["digest", `ghcr.io/corekraft/undercurrent/bff@${bffDigest}`],
  ]);
});

test("checks every signature and attestation of the Kore-built digests against the certificate claim corekraft/kore", async () => {
  const { runner, run } = fakeRunner();

  await verifyAppImageService(runner, service, koreBuilt, koreSource, [
    subject,
  ]);

  const cosignCalls = run.mock.calls.filter(
    ([command]) => command === "cosign",
  );
  expect(cosignCalls).toHaveLength(8);
  for (const [, args] of cosignCalls) {
    expect(flagOf(args, "--certificate-github-workflow-repository")).toBe(
      "corekraft/kore",
    );
    expect(flagOf(args, "--certificate-github-workflow-sha")).toBe(
      koreBuiltCommit,
    );
    expect(flagOf(args, "--certificate-identity")).toBe(subject);
  }
});
