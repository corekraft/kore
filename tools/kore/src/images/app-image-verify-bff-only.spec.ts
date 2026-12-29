import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import type { AppImageService } from "./app-image-lock.js";
import { verifyAppImageService } from "./app-image-verify.js";

const service = "lanes";
const source = "github.com/corekraft/lanes";
const commit = "0123456789abcdef0123456789abcdef01234567";
const subject = `https://github.com/corekraft/kore/.github/workflows/app-images.yml@${"1".repeat(40)}`;
const bffDigest = `sha256:${"b".repeat(64)}`;
const bffRepository = "ghcr.io/corekraft/lanes/bff";

test("a service with only a bff component gives ready when its bff passes, and checks no frontend", async () => {
  const entry: AppImageService = {
    commit,
    components: { bff: { repository: bffRepository, digest: bffDigest } },
  };
  const run = vi.fn<Runner["run"]>(async () => ({
    stdout: "",
    stderr: "",
    code: 0,
  }));
  const runner: Runner = { run };

  await expect(
    verifyAppImageService(runner, service, entry, source, [subject]),
  ).resolves.toBe("ready");

  const digestChecks = run.mock.calls.filter(
    ([command, args]) => command === "crane" && args[0] === "digest",
  );
  expect(digestChecks).toHaveLength(1);
  expect(
    run.mock.calls.some(([, args]) =>
      args.some((arg) => arg.includes("ghcr.io/corekraft/lanes/frontend")),
    ),
  ).toBe(false);
});
