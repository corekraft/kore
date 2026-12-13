import { expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { integrationFailureOf } from "./release-mark.js";

const subject =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v1.2.3";
const runUrl = "https://github.com/corekraft/kore/actions/runs/42";

type Answer = { stdout?: string; stderr?: string; fail?: true };

function fakeRunner(answer: (args: readonly string[]) => Answer) {
  const run = vi.fn<Runner["run"]>(async (command, args) => {
    const { stdout = "", stderr = "", fail } = answer(args);
    if (fail) {
      throw new CommandError(command, args, { stdout, stderr, code: 1 });
    }
    return { stdout, stderr, code: 0 };
  });
  return { runner: { run } satisfies Runner, run };
}

const assets = (...names: string[]): string =>
  JSON.stringify({ assets: names.map((name) => ({ name })) });

test("a release with no integration-failed asset passes and downloads nothing", async () => {
  const { runner, run } = fakeRunner(() => ({ stdout: assets("sbom.json") }));

  const cause = await integrationFailureOf(runner, subject);

  expect(cause).toBeUndefined();
  expect(run).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenCalledWith("gh", [
    "release",
    "view",
    "v1.2.3",
    "--repo",
    "corekraft/kore",
    "--json",
    "assets",
  ]);
});

test("a release with the integration-failed asset is refused, naming the release and the failed run", async () => {
  const { runner, run } = fakeRunner((args) =>
    args[1] === "view"
      ? { stdout: assets("integration-failed") }
      : { stdout: `${runUrl}\n` },
  );

  const cause = await integrationFailureOf(runner, subject);

  expect(cause).toBe(
    `integration failed for release v1.2.3 of corekraft/kore, failed run ${runUrl}. To fix: deploy a release whose integration passed, or fix main, release again and deploy that release`,
  );
  expect(run).toHaveBeenCalledWith("gh", [
    "release",
    "download",
    "v1.2.3",
    "--repo",
    "corekraft/kore",
    "--pattern",
    "integration-failed",
    "--output",
    "-",
  ]);
});

test("a subject that names no release tag is not checked", async () => {
  const { runner, run } = fakeRunner(() => ({}));

  const cause = await integrationFailureOf(
    runner,
    "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/heads/main",
  );

  expect(cause).toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("a release that gh cannot read is refused, so an unreadable mark never passes", async () => {
  const { runner } = fakeRunner(() => ({
    fail: true,
    stderr: "release not found",
  }));

  const cause = await integrationFailureOf(runner, subject);

  expect(cause).toBe(
    "cannot read release v1.2.3 of corekraft/kore to check its integration-failed mark: release not found. To fix: run gh auth login, or publish the release, then rerun kore images verify-release",
  );
});

test("an unexpected runner error is rethrown, not reported as a mark", async () => {
  const run = vi.fn<Runner["run"]>(async () => {
    throw new TypeError("boom");
  });

  await expect(integrationFailureOf({ run }, subject)).rejects.toThrow("boom");
});
