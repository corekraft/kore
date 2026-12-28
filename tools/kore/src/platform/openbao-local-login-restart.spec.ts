import { describe, expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { ProofCalls } from "./openbao-local-login-calls.js";
import { restartOpenBao } from "./openbao-local-login-restart.js";

const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });

interface Storage {
  sealedChecks?: number;
  sealedForever?: boolean;
  volume?: string;
}

function podAfterRestart(storage: Storage = {}): ProofCalls {
  let checks = 0;
  const runner = {
    run: async (command: string, args: readonly string[]) => {
      const line = [command, ...args].join(" ");
      if (line.includes("bao status")) {
        checks += 1;
        const sealed =
          storage.sealedForever === true ||
          checks <= (storage.sealedChecks ?? 0);
        return ok(JSON.stringify({ sealed }));
      }
      if (line.includes("get pvc")) {
        return ok(storage.volume ?? "Bound");
      }
      if (line.includes("/openbao/data")) {
        return ok("3\n");
      }
      return ok();
    },
  } as unknown as Runner;
  return new ProofCalls(runner);
}

describe("restartOpenBao: the server opens again", () => {
  test("reports that the server opened by itself on the first check", async () => {
    const sleep = vi.fn(async () => undefined);

    const summary = await restartOpenBao(podAfterRestart(), sleep);

    expect(summary).toBe(
      "pod deleted; opened again by itself after 1 checks; storage holds 3 entries",
    );
    expect(sleep).not.toHaveBeenCalled();
  });

  test("waits between the checks until the server opens, and counts them", async () => {
    const sleep = vi.fn(async () => undefined);

    const summary = await restartOpenBao(
      podAfterRestart({ sealedChecks: 2 }),
      sleep,
    );

    expect(summary).toContain("opened again by itself after 3 checks");
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(10_000);
  });
});

describe("restartOpenBao: the storage and the seal", () => {
  test("refuses storage whose volume is not bound after the pod is deleted", async () => {
    await expect(
      restartOpenBao(
        podAfterRestart({ volume: "Pending" }),
        async () => undefined,
      ),
    ).rejects.toThrow(
      "the storage did not keep its data: the volume is Pending and holds 3 entries",
    );
  });

  test("fails when the server stays sealed for every check, and names the seal key file on the node", async () => {
    const sleep = vi.fn(async () => undefined);

    await expect(
      restartOpenBao(podAfterRestart({ sealedForever: true }), sleep),
    ).rejects.toThrow(/static-seal\.key on k3d-kore-local-server-0/);
    expect(sleep).toHaveBeenCalledTimes(29);
  });
});
