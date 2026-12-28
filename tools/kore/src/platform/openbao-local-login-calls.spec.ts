import { afterEach, describe, expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import {
  ProofCalls,
  reasonOf,
  redact,
  runEnvironment,
} from "./openbao-local-login-calls.js";

interface Recorded {
  command: string;
  args: readonly string[];
  input?: string | undefined;
  env?: NodeJS.ProcessEnv | undefined;
}

function recording(result: RunResult): { runner: Runner; calls: Recorded[] } {
  const calls: Recorded[] = [];
  const runner = {
    run: async (
      command: string,
      args: readonly string[],
      options?: { input?: string; env?: NodeJS.ProcessEnv },
    ) => {
      calls.push({ command, args, input: options?.input, env: options?.env });
      return result;
    },
  } as unknown as Runner;
  return { runner, calls };
}

const commandLine = (call: Recorded): string =>
  [call.command, ...call.args].join(" ");

const succeeds = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("ProofCalls: the pod and the cluster", () => {
  test("runs a pod command through kubectl exec in the proof namespace and context", async () => {
    const { runner, calls } = recording(succeeds());

    await new ProofCalls(runner).podRun("ls /openbao");

    expect(calls.map(commandLine)).toEqual([
      "kubectl --context k3d-kore-local exec --stdin --namespace openbao openbao-0 -- sh -c ls /openbao",
    ]);
  });

  test("returns the standard output of a kubectl command that succeeds, in the proof context", async () => {
    const { runner, calls } = recording(succeeds("namespace/openbao\n"));

    const output = await new ProofCalls(runner).kubectl("get namespace", [
      "get",
      "namespace",
      "openbao",
    ]);

    expect(output).toBe("namespace/openbao\n");
    expect(calls.map(commandLine)).toEqual([
      "kubectl --context k3d-kore-local get namespace openbao",
    ]);
  });

  test("names the verb, the exit code and the redacted first line of stderr when a command fails", async () => {
    const { runner } = recording({
      stdout: "",
      stderr: "error from https://10.0.0.1:8200 with hvs.abc\nsecond line",
      code: 2,
    });

    await expect(
      new ProofCalls(runner).call("get pods", "kubectl", ["get", "pods"]),
    ).rejects.toThrow(
      "kubectl get pods failed with exit code 2: error from <address> with <token>",
    );
  });

  test("names the exec step when a pod command fails", async () => {
    const { runner } = recording({
      stdout: "",
      stderr: "pod not found",
      code: 1,
    });

    await expect(new ProofCalls(runner).podText("true")).rejects.toThrow(
      "exec failed with exit code 1: pod not found",
    );
  });
});

describe("ProofCalls: the token", () => {
  test("sends a token to the pod on standard input and keeps it out of the arguments", async () => {
    const { runner, calls } = recording(succeeds());

    await new ProofCalls(runner).bao(["read", "sys/example"], "hvs.secret");

    expect(calls.map(commandLine).join("\n")).not.toContain("hvs.secret");
    expect(calls.map((call) => call.input)).toEqual(["hvs.secret\n"]);
  });
});

describe("redact", () => {
  test("replaces each address, IP address and token with a plain word", () => {
    expect(
      redact("visit https://example.test/x and 10.1.2.3:8200 with hvs.abc"),
    ).toBe("visit <address> and <address> with <token>");
  });
});

describe("reasonOf", () => {
  test("reads the message of an error and the text of anything else", () => {
    expect(reasonOf(new Error("the stack failed"))).toBe("the stack failed");
    expect(reasonOf("plain text")).toBe("plain text");
  });
});

describe("runEnvironment", () => {
  test("drops the VAULT_ variables and keeps the rest of the environment", () => {
    vi.stubEnv("VAULT_TOKEN", "hvs.value");
    vi.stubEnv("PROOF_KEEP", "kept");

    const environment = runEnvironment();

    expect(environment.VAULT_TOKEN).toBeUndefined();
    expect(environment.PROOF_KEEP).toBe("kept");
  });
});
