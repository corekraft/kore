import type { Runner } from "../runtime/index.js";
import type { AppImageService } from "./app-image-lock.js";
import { verifyAppImageService } from "./app-image-verify.js";
import type { CopyEnvironment } from "./image-copy-env.js";
import { forwardAddress } from "./registry-name.js";

export async function checkAppImageCopy(
  runner: Runner,
  service: string,
  copied: AppImageService,
  expected: { source: string; subjects: readonly string[] },
  copy: CopyEnvironment,
): Promise<void> {
  const verdict = await verifyAppImageService(
    copyRunner(runner, copy),
    service,
    copied,
    expected.source,
    expected.subjects,
  ).catch((error: unknown) => {
    if (!isVerifierError(error)) {
      throw error;
    }
    throw new Error(
      `app image service ${service} did not pass the check at ${forwardAddress}. To fix: copy the locked images of ${service} to ${forwardAddress} again, then rerun the check. If the check fails again, do the fix in this result: ${error.message}`,
      { cause: error },
    );
  });
  if (verdict !== "ready") {
    throw new Error(
      `app image service ${service} has no signed image and attestations at ${forwardAddress}, so the copy is not ready. To fix: copy the locked images of ${service} to ${forwardAddress}, then rerun the check`,
    );
  }
}

function isVerifierError(error: unknown): error is Error {
  return (
    error instanceof Error && error.constructor === Error && !("code" in error)
  );
}

function copyRunner(runner: Runner, copy: CopyEnvironment): Runner {
  return {
    run: (command, args, options) =>
      runner.run(
        command,
        command === "cosign"
          ? [...args, "--registry-cacert", copy.caFile]
          : args,
        { ...options, env: copy.env },
      ),
  };
}
