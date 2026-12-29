import { describe, expect, it, vi } from "vitest";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";
import { ageDecryptBytes } from "./age-bytes.js";

const IDENTITY = "/run/keys/drill.txt";
const MARKER = "SECRET-CIPHER-MARKER";
const CIPHER = Buffer.from(`${MARKER}\u0001\u00ff`, "latin1");
const PLAIN = Buffer.from([0x1f, 0x8b, 0x08, 0x00]);

function runnerReturning(stdoutBytes: Buffer | undefined) {
  const run = vi.fn<Runner["run"]>(async () => ({
    stdout: "",
    ...(stdoutBytes === undefined ? {} : { stdoutBytes }),
    stderr: "",
    code: 0,
  }));
  return { runner: { run }, run };
}

function runnerFailingWith(error: unknown): Runner {
  return {
    run: vi.fn<Runner["run"]>(async () => {
      throw error;
    }),
  };
}

describe("ageDecryptBytes", () => {
  it("pipes the binary ciphertext in and returns the plaintext bytes out", async () => {
    const { runner, run } = runnerReturning(PLAIN);

    await expect(ageDecryptBytes(runner, IDENTITY, CIPHER)).resolves.toEqual(
      PLAIN,
    );
    expect(run).toHaveBeenCalledWith(
      "age",
      ["--decrypt", "--identity", IDENTITY],
      { inputBytes: CIPHER, output: "bytes" },
    );
  });

  it("refuses when the runner returns no bytes, rather than an empty dump", async () => {
    await expect(
      ageDecryptBytes(runnerReturning(undefined).runner, IDENTITY, CIPHER),
    ).rejects.toThrow(/returned no bytes; nothing was loaded/);
  });

  it("names the identity when age exits with an error, and keeps the ciphertext out of the error", async () => {
    const failure = new CommandError("age", [], {
      stdout: "",
      stderr: "no identity matched",
      code: 1,
    });

    const error = await ageDecryptBytes(
      runnerFailingWith(failure),
      IDENTITY,
      CIPHER,
    ).catch((caught: unknown) => caught);

    expect(String(error)).toContain(IDENTITY);
    expect(String(error)).toContain("no identity matched");
    expect(String(error)).toContain("damaged");
    expect(String(error)).not.toContain(MARKER);
  });

  it("passes a timeout through unchanged, since it is not an identity problem", async () => {
    const timeout = new CommandTimeoutError(
      "age",
      [],
      { stdout: "", stderr: "", code: 1 },
      1000,
      false,
    );

    await expect(
      ageDecryptBytes(runnerFailingWith(timeout), IDENTITY, CIPHER),
    ).rejects.toBe(timeout);
  });

  it("passes a missing age binary through unchanged, since it is not an identity problem", async () => {
    const missing = new Error("spawn age ENOENT");

    await expect(
      ageDecryptBytes(runnerFailingWith(missing), IDENTITY, CIPHER),
    ).rejects.toBe(missing);
  });
});
