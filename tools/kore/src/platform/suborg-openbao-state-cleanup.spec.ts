import { beforeEach, describe, expect, it, vi } from "vitest";
import { bao, kubectl, type Scope } from "./suborg-openbao-cluster.live.js";
import { cleanup } from "./suborg-openbao-state.live.js";
import { proofLabel } from "./suborg-openbao-proof.live.js";

vi.mock("./suborg-openbao-cluster.live.js", () => ({
  bao: vi.fn(),
  kubectl: vi.fn(),
}));

vi.mock("./suborg-openbao-proof.live.js", () => ({
  kvMount: "secret",
  newSuborg: "proof-three",
  proofLabel: "platform.kore.dev/proof=suborg-openbao",
  proofSuborgs: ["proof-one", "proof-two"],
  suborgSecretPath: (name: string) => `${name}/proof`,
}));

type Reply = { code?: number; stdout?: string; stderr?: string } | Error;

const scope: Scope = {
  runner: { run: vi.fn() },
  base: [],
  token: "stub-token",
};

const proofValues = [
  "bao kv metadata delete -mount=secret proof-one/proof",
  "bao kv metadata delete -mount=secret proof-two/proof",
  "bao kv metadata delete -mount=secret proof-three/proof",
];

const revoke = "bao token revoke -self";

function answerOpenbao(replies: Record<string, Reply>): void {
  vi.mocked(bao).mockImplementation(async (_scope, command) => {
    const reply = replies[command];
    if (reply === undefined) {
      throw new Error(`the stub OpenBao has no reply for: ${command}`);
    }
    if (reply instanceof Error) {
      throw reply;
    }
    return {
      code: reply.code ?? 0,
      stdout: reply.stdout ?? "",
      stderr: reply.stderr ?? "",
    };
  });
}

function scriptsRun(): string[] {
  return vi.mocked(bao).mock.calls.map(([, command]) => command);
}

function answerCleanup(
  overrides: Record<string, Reply> = {},
  kubeFailure?: Error,
): void {
  vi.mocked(kubectl).mockImplementation(async () => {
    if (kubeFailure !== undefined) {
      throw kubeFailure;
    }
    return "";
  });
  answerOpenbao({
    ...Object.fromEntries(proofValues.map((script) => [script, {}])),
    [revoke]: {},
    ...overrides,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("cleanup removes what the proof made, and revokes the token last", () => {
  it("deletes the proof's objects and every proof value, revokes the token last, and reports nothing left behind", async () => {
    answerCleanup();
    expect(await cleanup(scope)).toEqual([]);
    expect(scriptsRun()).toEqual([...proofValues, revoke]);
    expect(vi.mocked(kubectl).mock.calls[0]?.[1]).toEqual([
      "delete",
      "externalsecret,secret",
      "-A",
      "-l",
      proofLabel,
      "--ignore-not-found",
    ]);
  });
});

describe("cleanup reports the objects and the proof values it cannot remove", () => {
  it("still removes the proof values and revokes the token when deleting the objects fails, and reports the objects as left", async () => {
    answerCleanup(
      {},
      new Error("kubectl delete externalsecret,secret failed: Forbidden"),
    );
    const leftovers = await cleanup(scope);
    expect(leftovers).toHaveLength(1);
    expect(leftovers[0]).toMatch(/objects were not deleted/);
    expect(leftovers[0]).toMatch(/Forbidden/);
    expect(scriptsRun()).toEqual([...proofValues, revoke]);
  });

  it("reports a proof value it cannot remove, with its path and the command to remove it by hand", async () => {
    answerCleanup({
      "bao kv metadata delete -mount=secret proof-two/proof": {
        code: 1,
        stderr: "Code: 403. Errors:\n\n* permission denied",
      },
    });
    const leftovers = await cleanup(scope);
    expect(leftovers).toHaveLength(1);
    expect(leftovers[0]).toMatch(/secret\/proof-two\/proof/);
    expect(leftovers[0]).toMatch(/bao kv metadata delete/);
    expect(scriptsRun()).toContain(revoke);
  });

  it("counts a proof value that is already gone as removed", async () => {
    answerCleanup({
      "bao kv metadata delete -mount=secret proof-one/proof": {
        code: 1,
        stderr: "No value found at secret/metadata/proof-one/proof",
      },
    });
    expect(await cleanup(scope)).toEqual([]);
  });
});

describe("cleanup never throws, so a failing cleanup cannot hide the run's own failure", () => {
  it("reports a token it cannot revoke, and names the command to run by hand", async () => {
    answerCleanup({
      [revoke]: { code: 1, stderr: "Code: 403. permission denied" },
    });
    const leftovers = await cleanup(scope);
    expect(leftovers).toHaveLength(1);
    expect(leftovers[0]).toMatch(/was not revoked/);
    expect(leftovers[0]).toContain("bao token revoke -self");
  });

  it("reports every step the runner fails outright, and still tries the rest", async () => {
    answerCleanup(
      {
        "bao kv metadata delete -mount=secret proof-one/proof": new Error(
          "socket hang up",
        ),
        [revoke]: new Error("socket hang up"),
      },
      new Error("spawn kubectl ENOENT"),
    );
    const leftovers = await cleanup(scope);
    expect(leftovers).toHaveLength(3);
    expect(scriptsRun()).toEqual([...proofValues, revoke]);
  });
});
