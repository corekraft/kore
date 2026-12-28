import { describe, expect, test, vi } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { ProofCalls } from "./openbao-local-login-calls.js";
import { SealKey } from "./openbao-local-login-seal.js";

interface Call {
  command: string;
  args: readonly string[];
}

const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });

function nodeWith(answer: (call: Call) => RunResult): {
  seal: SealKey;
  calls: Call[];
} {
  const calls: Call[] = [];
  const runner = {
    run: vi.fn(async (command: string, args: readonly string[]) => {
      const call: Call = { command, args };
      calls.push(call);
      const result = answer(call);
      if (result.code !== 0) {
        throw new CommandError(command, args, result);
      }
      return result;
    }),
  } as unknown as Runner;
  return { seal: new SealKey(new ProofCalls(runner)), calls };
}

function callAt(calls: Call[], index: number): Call {
  const call = calls[index];
  if (call === undefined) {
    throw new Error(`No docker call at index ${index}`);
  }
  return call;
}

function script(call: Call): string {
  return call.args.join(" ");
}

describe("SealKey", () => {
  test("makes the key on the node with docker exec, mode 0400 and owner 100 group 1000", async () => {
    const { seal, calls } = nodeWith(() => ok());

    await seal.make();

    const make = callAt(calls, 0);
    expect(calls).toHaveLength(1);
    expect(make.command).toBe("docker");
    expect(make.args.slice(0, 3)).toEqual([
      "exec",
      "k3d-kore-local-server-0",
      "sh",
    ]);
    expect(script(make)).toContain("head -c 32 /dev/urandom");
    expect(script(make)).toContain("> /run/kore/openbao/static-seal.key");
    expect(script(make)).toContain(
      "chown 100:1000 /run/kore/openbao/static-seal.key",
    );
    expect(script(make)).toContain(
      "chmod 0400 /run/kore/openbao/static-seal.key",
    );
    expect(seal.owned).toBe(true);
  });

  test("never reads or prints the key: the script writes it to the file only", async () => {
    const { seal, calls } = nodeWith(() => ok());

    await seal.make();

    expect(script(callAt(calls, 0))).not.toMatch(/\b(cat|echo)\b/);
  });

  test("removes the newline from the key text, so OpenBao reads it as a base64 key", async () => {
    const { seal, calls } = nodeWith(() => ok());

    await seal.make();

    expect(script(callAt(calls, 0))).toContain("| tr -d '\\n' >");
  });

  test("refuses to replace a key that already exists on the node, and does not own it", async () => {
    const { seal, calls } = nodeWith(() => ({
      stdout: "",
      stderr: "",
      code: 3,
    }));

    await expect(seal.make()).rejects.toThrow(
      /already exists on k3d-kore-local-server-0/,
    );
    expect(seal.owned).toBe(false);
    await seal.remove();
    expect(calls).toHaveLength(1);
  });

  test("names the node and the check to run when docker exec cannot reach it", async () => {
    const { seal } = nodeWith(() => ({
      stdout: "",
      stderr: "Error: No such container: k3d-kore-local-server-0",
      code: 1,
    }));

    await expect(seal.make()).rejects.toThrow(
      /k3d-kore-local-server-0.*Check that the node runs with docker ps/s,
    );
  });

  test("keeps a key that a failed make may have written, so the removal still runs", async () => {
    const { seal, calls } = nodeWith((call) =>
      script(call).includes("head -c 32")
        ? { stdout: "", stderr: "chown: failed", code: 1 }
        : ok(),
    );

    await expect(seal.make()).rejects.toThrow();
    expect(seal.owned).toBe(true);
    await seal.remove();
    expect(script(callAt(calls, calls.length - 1))).toContain(
      "rm -f /run/kore/openbao/static-seal.key",
    );
  });
});

describe("SealKey: removing the key", () => {
  test("removes the key from the node with docker exec after making it", async () => {
    const { seal, calls } = nodeWith(() => ok());

    await seal.make();
    await seal.remove();

    const removal = callAt(calls, 1);
    expect(calls).toHaveLength(2);
    expect(removal.command).toBe("docker");
    expect(removal.args.slice(0, 2)).toEqual([
      "exec",
      "k3d-kore-local-server-0",
    ]);
    expect(script(removal)).toContain(
      "rm -f /run/kore/openbao/static-seal.key",
    );
  });

  test("removes nothing when it did not make the key", async () => {
    const { seal, calls } = nodeWith(() => ok());

    await seal.remove();

    expect(calls).toHaveLength(0);
  });

  test("names the node when the removal fails", async () => {
    const { seal } = nodeWith((call) =>
      script(call).includes("rm -f")
        ? { stdout: "", stderr: "rm: permission denied", code: 1 }
        : ok(),
    );

    await seal.make();

    await expect(seal.remove()).rejects.toThrow(/k3d-kore-local-server-0/);
  });
});
