import { describe, expect, it, vi } from "vitest";
import { readerAccounts } from "./suborg-openbao-cluster.live.js";
import {
  type Reply,
  fakeCluster,
  kube,
  scopeFor,
} from "./suborg-openbao-cluster-support.js";

vi.mock("./suborg-openbao-compose.live.js", () => ({
  compositionGaps: vi.fn((): string[] => []),
  convergeArgs: (cli: string, environment: string): string[] => [
    cli,
    environment,
  ],
  convergeFailure: (environment: string, code: number): string =>
    `stub-converge ${environment} exited ${code}`,
}));

vi.mock("./suborg-openbao-proof.live.js", () => ({
  externalSecretManifest: vi.fn(
    ({ name }: { name: string }): string => `stub-manifest ${name}`,
  ),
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
  podInput: (token: string, values: readonly string[] = []): string =>
    [token, ...values].map((line) => `${line}\n`).join(""),
  proofSuborgs: ["proof-one", "proof-two"],
  readerServiceAccount: "stub-reader",
  suborgNamespace: (name: string): string => `stub-namespace-${name}`,
  suborgSecretPath: (name: string): string => `${name}/proof`,
  suborgStore: (name: string): string => `stub-store-${name}`,
}));

const notFound = (name: string): Reply => ({
  code: 1,
  stderr: `Error from server (NotFound): serviceaccounts "${name}" not found`,
});

describe("readerAccounts", () => {
  it("returns only the proof namespaces whose reader ServiceAccount exists", async () => {
    const { runner } = fakeCluster(
      kube((joined) =>
        joined.includes("stub-namespace-proof-one")
          ? { stdout: "serviceaccount/stub-reader\n" }
          : notFound("stub-reader"),
      ),
    );
    expect(await readerAccounts(scopeFor(runner))).toEqual([
      "stub-namespace-proof-one",
    ]);
  });

  it("rejects when the cluster cannot be reached, instead of reporting no accounts", async () => {
    const { runner } = fakeCluster(
      kube(() => ({
        code: 1,
        stderr:
          "The connection to the server 127.0.0.1:6443 was refused - did you specify the right host or port?",
      })),
    );
    await expect(readerAccounts(scopeFor(runner))).rejects.toThrow(
      /was refused/,
    );
  });
});
