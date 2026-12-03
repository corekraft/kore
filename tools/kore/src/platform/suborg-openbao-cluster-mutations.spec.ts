import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandTimeoutError } from "../runtime/index.js";
import { composeNewSuborg, seedValue } from "./suborg-openbao-cluster.live.js";
import {
  type Answer,
  type Reply,
  fakeCluster,
  kube,
  scopeFor,
  scriptsOf,
  token,
} from "./suborg-openbao-cluster-support.js";
import {
  compositionGaps,
  convergeArgs,
  convergeFailure,
} from "./suborg-openbao-compose.live.js";

vi.mock("./suborg-openbao-compose.live.js", () => ({
  compositionGaps: vi.fn((): string[] => []),
  convergeArgs: vi.fn((cli: string, environment: string): string[] => [
    cli,
    environment,
  ]),
  convergeFailure: vi.fn(
    (environment: string, code: number): string =>
      `stub-converge ${environment} exited ${code}`,
  ),
}));

vi.mock("./suborg-openbao-proof.live.js", () => ({
  externalSecretManifest: (): string => "stub-manifest",
  kvMount: "secret",
  newSuborg: "stub-new",
  openbaoAuditFile: "/stub/audit.log",
  podExecArgs: (base: readonly string[], command: string): string[] => [
    ...base,
    "exec",
    "-i",
    "stub-pod",
    "--",
    command,
  ],
  podInput: (operatorToken: string, values: readonly string[] = []): string =>
    [operatorToken, ...values].map((line) => `${line}\n`).join(""),
  proofSuborgs: ["proof-one", "proof-two"],
  readerServiceAccount: "stub-reader",
  suborgNamespace: (name: string): string => `stub-namespace-${name}`,
  suborgSecretPath: (name: string): string => `${name}/proof`,
  suborgStore: (name: string): string => `stub-store-${name}`,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const notFound = (kind: string, name: string): Reply => ({
  code: 1,
  stderr: `Error from server (NotFound): ${kind} "${name}" not found`,
});

function converge(reply: Reply): Answer {
  return (call) => (call.command === process.execPath ? reply : undefined);
}

describe("composeNewSuborg converges the copy, then checks the objects it composed", () => {
  it("runs kore local up for the environment with this node, then names no gap when every object exists", async () => {
    const { runner, calls } = fakeCluster((call) =>
      call.command === process.execPath
        ? {}
        : kube(() => ({ stdout: "found\n" }))(call),
    );
    await composeNewSuborg(scopeFor(runner), "local");
    expect(convergeArgs).toHaveBeenCalledWith(
      expect.stringMatching(/cli\/cli\.js$/),
      "local",
    );
    expect(calls[0]?.command).toBe(process.execPath);
    expect(calls[0]?.args).toEqual([
      expect.stringMatching(/cli\/cli\.js$/),
      "local",
    ]);
    expect(compositionGaps).toHaveBeenCalledWith({
      namespaceFound: true,
      readerFound: true,
      storeFound: true,
    });
  });

  it("fails with the convergence's own failure, and checks nothing after it, when kore local up exits non-zero", async () => {
    const { runner, calls } = fakeCluster(
      converge({ code: 1, stderr: "lock held" }),
    );
    await expect(composeNewSuborg(scopeFor(runner), "local")).rejects.toThrow(
      "stub-converge local exited 1",
    );
    expect(convergeFailure).toHaveBeenCalledWith("local", 1);
    expect(calls.map((call) => call.command)).toEqual([process.execPath]);
  });

  it("fails on each gap the composition left, and reports only the objects the cluster lacks", async () => {
    vi.mocked(compositionGaps).mockReturnValueOnce([
      "stub-reader is missing: the suborg composition (#1595) creates it",
    ]);
    const { runner } = fakeCluster((call) =>
      call.command === process.execPath
        ? {}
        : kube((joined) =>
            joined.includes("get namespace")
              ? { stdout: "namespace/x\n" }
              : notFound("serviceaccounts", "stub-reader"),
          )(call),
    );
    await expect(composeNewSuborg(scopeFor(runner), "local")).rejects.toThrow(
      /stub-reader is missing: the suborg composition \(#1595\)/,
    );
    expect(compositionGaps).toHaveBeenCalledWith({
      namespaceFound: true,
      readerFound: false,
      storeFound: false,
    });
  });
  it("names a convergence that timed out as a timeout, never as an exit code", async () => {
    const timeout = new CommandTimeoutError(
      process.execPath,
      [],
      { code: 1, stdout: "", stderr: "" },
      1000,
      true,
    );
    const { runner } = fakeCluster(converge(timeout));
    await expect(composeNewSuborg(scopeFor(runner), "local")).rejects.toThrow(
      /timed out after 1000ms/,
    );
    expect(convergeFailure).not.toHaveBeenCalled();
  });
});

describe("seedValue writes the proof value on stdin, never in argv", () => {
  it("sends a fresh value on stdin after the token, and never in the command", async () => {
    const { runner, calls } = fakeCluster(() => ({}));
    const value = await seedValue(scopeFor(runner), "proof-three");
    expect(value).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(calls[0]?.input).toBe(`${token}\n${value}\n`);
    expect(calls[0]?.args.join(" ")).not.toContain(value);
    expect(scriptsOf(calls)[0]).not.toContain(value);
  });

  it("writes the value to the proof path of the suborg it names", async () => {
    const { runner, calls } = fakeCluster(() => ({}));
    await seedValue(scopeFor(runner), "proof-three");
    expect(scriptsOf(calls)[0]).toBe(
      'read -r PROOF_VALUE; bao kv put -mount=secret proof-three/proof value="$PROOF_VALUE" >/dev/null',
    );
  });

  it("fails with the cause and a remedy when OpenBao refuses the write", async () => {
    const { runner } = fakeCluster(() => ({
      code: 2,
      stderr: "Code: 403. Errors:\n\n* permission denied",
    }));
    const failure = seedValue(scopeFor(runner), "proof-three");
    await expect(failure).rejects.toThrow(
      /could not write the proof value at secret\/proof-three\/proof/,
    );
    await expect(failure).rejects.toThrow(/permission denied/);
    await expect(failure).rejects.toThrow(/KV mount must exist/);
  });
});
