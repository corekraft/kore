import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";

function isIdentityFailure(error: unknown): error is CommandError {
  return (
    error instanceof CommandError && !(error instanceof CommandTimeoutError)
  );
}

export async function ageDecryptBytes(
  runner: Runner,
  identity: string,
  ciphertext: Buffer,
): Promise<Buffer> {
  let result;
  try {
    result = await runner.run("age", ["--decrypt", "--identity", identity], {
      inputBytes: ciphertext,
      output: "bytes",
    });
  } catch (error) {
    if (!isIdentityFailure(error)) {
      throw error;
    }
    const detail = error.result.stderr.trim();
    throw new Error(
      `age could not decrypt the backup with the identity at ${identity}: ${detail}; check that the identity file exists and holds the key the backup job wrote, or that the stored object is not damaged; nothing was loaded`,
      { cause: error },
    );
  }
  if (result.stdoutBytes === undefined) {
    throw new Error(
      `age returned no bytes; nothing was loaded. Check that the runner returns stdoutBytes for output: "bytes"`,
    );
  }
  return result.stdoutBytes;
}
