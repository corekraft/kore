import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyAndSettle,
  auditLineCount,
  auditSince,
  exists,
} from "./suborg-openbao-cluster.live.js";
import {
  type Answer,
  type Reply,
  baoScript,
  fakeCluster,
  kube,
  openbao,
  scopeFor,
} from "./suborg-openbao-cluster-support.js";
import {
  externalSecretManifest,
  openbaoAuditFile,
} from "./suborg-openbao-proof.live.js";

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

afterEach(() => {
  vi.useRealTimers();
});

const notFound = (kind: string, name: string): Reply => ({
  code: 1,
  stderr: `Error from server (NotFound): ${kind} "${name}" not found`,
});

describe("exists", () => {
  it("reports an object the cluster holds as present", async () => {
    const { runner } = fakeCluster(
      kube(() => ({ stdout: "namespace/kore-suborg-proof-one\n" })),
    );
    expect(
      await exists(scopeFor(runner), "namespace", "kore-suborg-proof-one"),
    ).toBe(true);
  });

  it("reports an object the cluster says is not found as absent, not as an error", async () => {
    const { runner } = fakeCluster(
      kube(() => notFound("namespaces", "kore-suborg-proof-three")),
    );
    expect(
      await exists(scopeFor(runner), "namespace", "kore-suborg-proof-three"),
    ).toBe(false);
  });

  it("fails with the cause and a remedy when the cluster cannot be reached", async () => {
    const { runner } = fakeCluster(
      kube(() => ({
        code: 1,
        stderr:
          "The connection to the server 127.0.0.1:6443 was refused - did you specify the right host or port?",
      })),
    );
    const failure = exists(
      scopeFor(runner),
      "namespace",
      "kore-suborg-proof-one",
    );
    await expect(failure).rejects.toThrow(
      /get namespace kore-suborg-proof-one failed/,
    );
    await expect(failure).rejects.toThrow(/was refused/);
    await expect(failure).rejects.toThrow(/kube context/);
    await expect(failure).rejects.toThrow(/run the proof again/);
  });
});

const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

const readyAnswer: Answer = kube((joined) => {
  if (joined.includes("apply -f -")) {
    return {};
  }
  if (joined.includes("jsonpath={.status")) {
    return { stdout: "True" };
  }
  if (joined.includes("jsonpath={.data.value}")) {
    return { stdout: base64("s3cret") };
  }
  if (joined.includes("get secret")) {
    return { stdout: "secret/own-secret\n" };
  }
  return undefined;
});

describe("applyAndSettle reports what the cluster holds", () => {
  it("streams the ExternalSecret on stdin, then returns the value once it is Ready", async () => {
    const { runner, calls } = fakeCluster(readyAnswer);
    const result = await applyAndSettle(
      scopeFor(runner),
      "proof-one",
      "own",
      "proof-one/proof",
      "True",
    );
    expect(result).toEqual({ status: "True", value: "s3cret" });
    expect(externalSecretManifest).toHaveBeenCalledWith({
      suborg: "proof-one",
      name: "own",
      key: "proof-one/proof",
    });
    const apply = calls.find((call) => call.args.includes("apply"));
    expect(apply?.input).toBe("stub-manifest own");
    expect(apply?.args.join(" ")).not.toContain("proof-one/proof");
  });

  it("returns no value when a refused ExternalSecret never materialised its Secret", async () => {
    const { runner } = fakeCluster(
      kube((joined) => {
        if (joined.includes("apply -f -")) {
          return {};
        }
        if (joined.includes("jsonpath={.status")) {
          return { stdout: "False" };
        }
        return notFound("secrets", "refused-secret");
      }),
    );
    const result = await applyAndSettle(
      scopeFor(runner),
      "proof-two",
      "refused",
      "proof-one/proof",
      "False",
    );
    expect(result).toEqual({ status: "False", value: undefined });
  });
});

describe("applyAndSettle settles, gives up and fails with a remedy", () => {
  it("gives up at the settle deadline with the last status it saw, so the claim fails rather than hangs", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    const { runner, calls } = fakeCluster(
      kube((joined) => {
        if (joined.includes("apply -f -")) {
          return {};
        }
        if (joined.includes("jsonpath={.status")) {
          return { stdout: "" };
        }
        return notFound("secrets", "own-secret");
      }),
    );
    const settled = applyAndSettle(
      scopeFor(runner),
      "proof-one",
      "own",
      "proof-one/proof",
      "True",
    );
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    await expect(settled).resolves.toEqual({
      status: undefined,
      value: undefined,
    });
    const polls = calls.filter((call) =>
      call.args.some((arg) => arg.includes("jsonpath={.status")),
    );
    expect(polls.length).toBeGreaterThan(1);
    expect(polls.length).toBeLessThanOrEqual(25);
  });

  it("fails with the cause and a remedy when kubectl cannot apply the ExternalSecret", async () => {
    const { runner } = fakeCluster(
      kube(() => ({
        code: 1,
        stderr: 'error: unable to recognize "-": no matches for kind',
      })),
    );
    const failure = applyAndSettle(
      scopeFor(runner),
      "proof-one",
      "own",
      "proof-one/proof",
      "True",
    );
    await expect(failure).rejects.toThrow(/kubectl apply -f - failed/);
    await expect(failure).rejects.toThrow(/unable to recognize/);
    await expect(failure).rejects.toThrow(/run the proof again/);
  });
});

function auditLog(lines: string[]): Answer {
  return (call) => {
    const script = baoScript(call);
    if (script === `wc -l < ${openbaoAuditFile}`) {
      return { stdout: `${lines.length}\n` };
    }
    const tail = /^tail -n \+(\d+) (\S+)$/.exec(script ?? "");
    if (tail !== null && tail[2] === openbaoAuditFile) {
      return {
        stdout: lines
          .slice(Number(tail[1]) - 1)
          .map((line) => `${line}\n`)
          .join(""),
      };
    }
    return undefined;
  };
}

describe("auditLineCount", () => {
  it("counts the audit log's lines when the run starts", async () => {
    const { runner } = fakeCluster(auditLog(["a", "b", "c"]));
    expect(await auditLineCount(scopeFor(runner))).toBe(3);
  });

  it("refuses a line count it cannot read, rather than reading from a line it does not know", async () => {
    const { runner } = fakeCluster(
      openbao({ [`wc -l < ${openbaoAuditFile}`]: { stdout: "many\n" } }),
    );
    await expect(auditLineCount(scopeFor(runner))).rejects.toThrow(
      /line count/,
    );
  });
});

describe("auditSince", () => {
  it("reads only the audit entries written after the count, so an earlier run's entries cannot pass the check", async () => {
    const lines = ["old-1", "old-2", "old-3"];
    const { runner } = fakeCluster(auditLog(lines));
    const mark = await auditLineCount(scopeFor(runner));
    lines.push("new-1", "new-2");
    expect(await auditSince(scopeFor(runner), mark)).toBe("new-1\nnew-2\n");
  });

  it("returns nothing when this run recorded nothing, even if the log holds earlier entries", async () => {
    const lines = ["old-1", "old-2"];
    const { runner } = fakeCluster(auditLog(lines));
    const mark = await auditLineCount(scopeFor(runner));
    expect(await auditSince(scopeFor(runner), mark)).toBe("");
  });

  it("fails with a remedy when the audit log cannot be read", async () => {
    const { runner } = fakeCluster(
      openbao({
        [`tail -n +1 ${openbaoAuditFile}`]: {
          code: 1,
          stderr: "tail: cannot open '/openbao/audit/audit.log'",
        },
      }),
    );
    const failure = auditSince(scopeFor(runner), 0);
    await expect(failure).rejects.toThrow(/audit device/);
    await expect(failure).rejects.toThrow(/run the proof again/);
  });
});
