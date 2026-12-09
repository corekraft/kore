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
  );
  if (verdict !== "ready") {
    throw new Error(
      `app image service ${service} has no signed image and attestations at ${forwardAddress}, so the copy is not ready. To fix: copy the locked images of ${service} to ${forwardAddress}, then rerun the check`,
    );
  }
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
