import { expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { copyAndVerify, type CopySession } from "./image-copy-run.js";
import type { Artifact } from "./image-copy-plan.js";

vi.mock("./image-copy-plan.js", () => ({
  ghcrHost: "ghcr.io",
  derivedTags: (digest: string) => ({
    signature: `sig-${digest.slice(7, 9)}`,
    attestation: `att-${digest.slice(7, 9)}`,
  }),
}));
vi.mock("./registry-name.js", () => ({ forwardAddress: "127.0.0.1:30500" }));

const a = `sha256:${"a".repeat(64)}`;
const artifacts: Artifact[] = [
  { repository: "corekraft/auth/frontend", digest: a, origin: "auth frontend" },
];
const goodSigner = "signer-b";

function registry(seed: Record<string, string>): {
  runner: Runner;
  store: Map<string, string>;
  calls: { command: string; args: string[] }[];
} {
  const store = new Map(Object.entries(seed));
  const calls: { command: string; args: string[] }[] = [];
  const runner: Runner = {
    run: async (command, args) => {
      calls.push({ command, args: [...args] });
      if (command === "cosign") {
        if (args[args.indexOf("--certificate-identity") + 1] !== goodSigner) {
          throw new CommandError(command, args, {
            stdout: "",
            stderr: "Error: no matching signatures:",
            code: 1,
          });
        }
        return { stdout: "", stderr: "", code: 0 };
      }
      const [subcommand, first = "", second = ""] = args;
      if (subcommand === "copy") {
        const value = store.get(first);
        if (value === undefined) {
          throw new CommandError(command, args, {
            stdout: "",
            stderr: "MANIFEST_UNKNOWN",
            code: 1,
          });
        }
        store.set(second, value);
        return { stdout: "", stderr: "", code: 0 };
      }
      const value = store.get(first);
      if (value === undefined) {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: "MANIFEST_UNKNOWN",
          code: 1,
        });
      }
      return { stdout: `${value}\n`, stderr: "", code: 0 };
    },
  };
  return { runner, store, calls };
}

const ghcrSeed = (digest: string): Record<string, string> => ({
  [`ghcr.io/corekraft/auth/frontend@${digest}`]: digest,
  "ghcr.io/corekraft/auth/frontend:sig-aa": "sha256:" + "0".repeat(64),
  "ghcr.io/corekraft/auth/frontend:att-aa": "sha256:" + "0".repeat(64),
});

function sessionFor(
  runner: Runner,
  signers = ["signer-a", goodSigner],
): CopySession {
  return { runner, env: {}, caFile: "/d/ca.crt", signers };
}

function cosignAnswering(base: Runner, signer: string, stderr: string): Runner {
  return {
    run: async (command, args, options) => {
      if (
        command === "cosign" &&
        args[args.indexOf("--certificate-identity") + 1] === signer
      ) {
        throw new CommandError(command, args, { stdout: "", stderr, code: 1 });
      }
      return await base.run(command, args, options);
    },
  };
}

test("a digest GHCR no longer has is a named failure, and nothing is copied", async () => {
  const seed = ghcrSeed(a);
  delete seed[`ghcr.io/corekraft/auth/frontend@${a}`];
  const { runner, calls } = registry(seed);

  await expect(copyAndVerify(sessionFor(runner), artifacts)).rejects.toThrow(
    [
      "GHCR no longer has what the records name, so nothing was copied:",
      `  auth frontend: ghcr.io/corekraft/auth/frontend@${a} is not in GHCR`,
      "To fix: restore the package in GHCR, or remove the digest from the release record, then rerun the copy.",
    ].join("\n"),
  );
  expect(calls.some((call) => call.args[0] === "copy")).toBe(false);
});

test("a GHCR digest that differs from the record is a named failure that says how to fix it", async () => {
  const other = `sha256:${"c".repeat(64)}`;
  const seed = ghcrSeed(a);
  seed[`ghcr.io/corekraft/auth/frontend@${a}`] = other;
  const { runner, calls } = registry(seed);

  await expect(copyAndVerify(sessionFor(runner), artifacts)).rejects.toThrow(
    `ghcr.io/corekraft/auth/frontend@${a} (auth frontend) answered ${other}, not the digest the record names, ${a}. To fix: correct the record's digest, or investigate the GHCR package before rerunning.`,
  );
  expect(calls.some((call) => call.args[0] === "copy")).toBe(false);
});

test("an error from GHCR other than a missing reference is rethrown, not read as missing", async () => {
  const failing: Runner = {
    run: async (command, args) => {
      throw new CommandError(command, args, {
        stdout: "",
        stderr: "connection reset",
        code: 1,
      });
    },
  };

  await expect(copyAndVerify(sessionFor(failing), artifacts)).rejects.toThrow(
    "connection reset",
  );
});

test("a destination that already holds the digest is not copied again, and is reported as present", async () => {
  const seed = {
    ...ghcrSeed(a),
    [`127.0.0.1:30500/corekraft/auth/frontend@${a}`]: a,
    "127.0.0.1:30500/corekraft/auth/frontend:sig-aa":
      "sha256:" + "0".repeat(64),
    "127.0.0.1:30500/corekraft/auth/frontend:att-aa":
      "sha256:" + "0".repeat(64),
  };
  const { runner, calls } = registry(seed);

  const result = await copyAndVerify(sessionFor(runner), artifacts);

  expect(calls.some((call) => call.args[0] === "copy")).toBe(false);
  expect(result.present).toEqual([
    `127.0.0.1:30500/corekraft/auth/frontend@${a}`,
    "127.0.0.1:30500/corekraft/auth/frontend:sig-aa",
    "127.0.0.1:30500/corekraft/auth/frontend:att-aa",
  ]);
  expect(result.copied).toEqual([]);
});

test("each copy is verified by the first trusted signer that verifies it, and that signer is recorded", async () => {
  const { runner } = registry(ghcrSeed(a));

  const result = await copyAndVerify(sessionFor(runner), artifacts);

  expect(result.verified).toEqual([
    {
      reference: `127.0.0.1:30500/corekraft/auth/frontend@${a}`,
      signer: goodSigner,
    },
  ]);
});

test("a copy no trusted signer verifies is a named failure, naming its origin and reference", async () => {
  const { runner } = registry(ghcrSeed(a));

  await expect(
    copyAndVerify(sessionFor(runner, ["signer-a", "signer-c"]), artifacts),
  ).rejects.toThrow(
    `auth frontend: no trusted signer verifies 127.0.0.1:30500/corekraft/auth/frontend@${a}. To fix: check the image policy's trusted subjects for the environment, or re-sign or re-publish the digest, then rerun the copy.`,
  );
});

test("a signer whose identity does not match, in cosign's words, is refused and the next trusted signer verifies", async () => {
  const { runner: base } = registry(ghcrSeed(a));
  const runner = cosignAnswering(
    base,
    "signer-a",
    "Error: none of the expected identities matched what was in the certificate, got subjects [signer-a@example.com]",
  );

  const result = await copyAndVerify(sessionFor(runner), artifacts);

  expect(result.verified.map((entry) => entry.signer)).toEqual([goodSigner]);
});

test("a cosign failure that is not a signature or identity answer is rethrown, naming the copy and the signer, and no later signer is tried", async () => {
  const { runner: base, calls } = registry(ghcrSeed(a));
  const runner = cosignAnswering(
    base,
    "signer-a",
    "Error: x509: certificate signed by unknown authority",
  );

  await expect(copyAndVerify(sessionFor(runner), artifacts)).rejects.toThrow(
    new Error(
      `auth frontend: cosign could not verify 127.0.0.1:30500/corekraft/auth/frontend@${a} for signer-a: Error: x509: certificate signed by unknown authority. To fix: check the registry forward, CA or Sigstore access that the message above names, then rerun the copy.`,
    ),
  );
  expect(
    calls.some(
      (call) => call.command === "cosign" && call.args.includes(goodSigner),
    ),
  ).toBe(false);
});

test("a copy that reads back another digest is a named failure, not a pass", async () => {
  const other = `sha256:${"b".repeat(64)}`;
  const { runner, store } = registry(ghcrSeed(a));
  const readBack = store.set.bind(store);
  store.set = (key, value) =>
    readBack(key, key.endsWith(`@${a}`) ? other : value);

  await expect(copyAndVerify(sessionFor(runner), artifacts)).rejects.toThrow(
    `127.0.0.1:30500/corekraft/auth/frontend@${a} answered ${other} after the copy, not ${a}. To fix: delete the reference in the vps registry, then rerun the copy.`,
  );
});

test("a derived tag that reads back another digest is a named failure that says how to fix it", async () => {
  const other = `sha256:${"d".repeat(64)}`;
  const { runner, store } = registry(ghcrSeed(a));
  const readBack = store.set.bind(store);
  store.set = (key, value) =>
    readBack(key, key.endsWith(":sig-aa") ? other : value);

  await expect(copyAndVerify(sessionFor(runner), artifacts)).rejects.toThrow(
    `127.0.0.1:30500/corekraft/auth/frontend:sig-aa answered ${other} after the copy, not ${"sha256:" + "0".repeat(64)}. To fix: delete the reference in the vps registry, then rerun the copy.`,
  );
});
