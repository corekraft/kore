import { afterEach, describe, expect, test, vi } from "vitest";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
  type RunResult,
} from "../runtime/index.js";
import {
  makeAccount,
  ProofCalls,
  reasonOf,
  redact,
  removeAccount,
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
      if (result.code !== 0) {
        throw new CommandError(command, args, result);
      }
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

describe("ProofCalls: a command that fails", () => {
  test("hands back the exit code and the output of a pod command that fails, instead of rejecting", async () => {
    const failed = { stdout: "sealed\n", stderr: "pod is sealed", code: 2 };
    const { runner } = recording(failed);

    await expect(new ProofCalls(runner).podRun("bao status")).resolves.toEqual(
      failed,
    );
  });

  test("hands back the exit code of a raw command that fails, instead of rejecting", async () => {
    const { runner } = recording({ stdout: "", stderr: "not found", code: 1 });

    await expect(
      new ProofCalls(runner).raw("helm", ["uninstall", "openbao"]),
    ).resolves.toMatchObject({ code: 1, stderr: "not found" });
  });

  test("still rejects a failure that is not a command result, such as a missing program", async () => {
    const runner = {
      run: async () => {
        throw new Error("spawn kubectl ENOENT");
      },
    } as unknown as Runner;

    await expect(new ProofCalls(runner).podRun("true")).rejects.toThrow(
      "spawn kubectl ENOENT",
    );
  });

  test("still rejects a command that timed out, because it hung rather than failed", async () => {
    const runner = {
      run: async (command: string, args: readonly string[]) => {
        throw new CommandTimeoutError(
          command,
          args,
          { stdout: "", stderr: "", code: 1 },
          1000,
          false,
        );
      },
    } as unknown as Runner;

    await expect(new ProofCalls(runner).raw("tofu", ["plan"])).rejects.toThrow(
      "timed out after 1000ms",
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

describe("ProofCalls: the login account", () => {
  const noAccount =
    'Error from server (NotFound): serviceaccounts "openbao-bootstrap" not found';
  const token = ["hvs", "token", "secret"].join(".");

  test("makes the login account in the proof namespace, in the proof context", async () => {
    const { runner, calls } = recording(succeeds());

    await expect(makeAccount(new ProofCalls(runner))).resolves.toBe("made");

    expect(calls.map(commandLine)).toEqual([
      "kubectl --context k3d-kore-local create serviceaccount openbao-bootstrap --namespace openbao",
    ]);
  });

  test("uses an account that already stands, and says it did not make it", async () => {
    const { runner } = recording({
      stdout: "",
      stderr:
        'Error from server (AlreadyExists): serviceaccounts "openbao-bootstrap" already exists',
      code: 1,
    });

    await expect(makeAccount(new ProofCalls(runner))).resolves.toBe("used");
  });

  test("names the command and the error text when the account cannot be made", async () => {
    const { runner } = recording({ stdout: "", stderr: "forbidden", code: 1 });

    await expect(makeAccount(new ProofCalls(runner))).rejects.toThrow(
      "kubectl create serviceaccount failed with exit code 1: forbidden",
    );
  });

  test("keeps a token out of the error text of a failed make", async () => {
    const { runner } = recording({
      stdout: "",
      stderr: `denied with ${token}`,
      code: 1,
    });

    await expect(makeAccount(new ProofCalls(runner))).rejects.not.toThrow(
      token,
    );
  });

  test("removes the login account from the proof namespace and waits for it to end", async () => {
    const { runner, calls } = recording(succeeds());

    await removeAccount(new ProofCalls(runner));

    expect(calls.map(commandLine)).toEqual([
      "kubectl --context k3d-kore-local delete serviceaccount openbao-bootstrap --namespace openbao --wait=true",
    ]);
  });

  test("does not call a missing account removed, and names the command to remove it by hand", async () => {
    const { runner } = recording({ stdout: "", stderr: noAccount, code: 1 });

    await expect(removeAccount(new ProofCalls(runner))).rejects.toThrow(
      /not found.*Remove the account by hand with kubectl --context k3d-kore-local --namespace openbao delete serviceaccount openbao-bootstrap/s,
    );
  });

  test("keeps a token out of the error text of a failed removal", async () => {
    const { runner } = recording({
      stdout: "",
      stderr: `denied with ${token}`,
      code: 1,
    });

    await expect(removeAccount(new ProofCalls(runner))).rejects.not.toThrow(
      token,
    );
  });
});

describe("ProofCalls: the output of a failed tofu call", () => {
  const loginToken = ["run", "login", "token"].join("-");
  const openBaoToken = ["s", "x".repeat(24)].join(".");
  const webToken = [
    `eyJ${"a".repeat(20)}`,
    "b".repeat(20),
    "c".repeat(20),
  ].join(".");

  test("names every line of the error output of tofu, with each token redacted", async () => {
    const { runner } = recording({
      stdout: "",
      stderr: [
        `Error: denied for ${loginToken}`,
        "  at https://10.0.0.1:8200",
        `  with ${openBaoToken} and ${webToken}`,
      ].join("\n"),
      code: 1,
    });

    await expect(
      new ProofCalls(runner).tofu("plan", { VAULT_TOKEN: loginToken }, [
        "plan",
      ]),
    ).rejects.toThrow(
      "tofu plan failed with exit code 1: Error: denied for <token>\n  at <address>\n  with <token> and <token>",
    );
  });

  test("keeps the login token out of the error text of a failed tofu call", async () => {
    const { runner } = recording({
      stdout: "",
      stderr: `Error: denied for ${loginToken}`,
      code: 1,
    });

    await expect(
      new ProofCalls(runner).tofu("apply", { VAULT_TOKEN: loginToken }, [
        "apply",
      ]),
    ).rejects.not.toThrow(loginToken);
  });
});

describe("redact", () => {
  test("replaces each address, IP address and token with a plain word", () => {
    expect(
      redact("visit https://example.test/x and 10.1.2.3:8200 with hvs.abc"),
    ).toBe("visit <address> and <address> with <token>");
  });

  test("replaces the exact login token of the run when one is given", () => {
    const loginToken = ["run", "login", "token"].join("-");

    expect(redact(`denied for ${loginToken}`, loginToken)).toBe(
      "denied for <token>",
    );
  });

  test("replaces each OpenBao token that starts with s., b. or r. and has 20 or more characters", () => {
    const service = ["s", "x".repeat(20)].join(".");
    const batch = ["b", "y".repeat(24)].join(".");
    const recovery = ["r", "z".repeat(22)].join(".");

    expect(redact(`${service} ${batch} ${recovery}`)).toBe(
      "<token> <token> <token>",
    );
  });

  test("keeps a short word that starts with s. and is under 20 characters", () => {
    expect(redact("the file s.short is kept")).toBe("the file s.short is kept");
  });

  test("replaces each JSON web token", () => {
    const webToken = [
      `eyJ${"a".repeat(20)}`,
      "b".repeat(20),
      "c".repeat(20),
    ].join(".");

    expect(redact(`bearer ${webToken}`)).toBe("bearer <token>");
  });
});

describe("reasonOf", () => {
  test("reads the message of an error and the text of anything else", () => {
    expect(reasonOf(new Error("the stack failed"))).toBe("the stack failed");
    expect(reasonOf("plain text")).toBe("plain text");
  });

  test("redacts the addresses and tokens in the message it returns", () => {
    expect(
      reasonOf(new Error("refused at https://10.0.0.1:8200 with hvs.abc")),
    ).toBe("refused at <address> with <token>");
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
