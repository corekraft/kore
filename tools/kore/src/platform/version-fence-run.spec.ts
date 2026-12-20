import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { fakeRepository } from "./platform-support.js";
import { readRunVersion } from "./version-fence-run.js";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
vi.mock("./probe.js", () => ({
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

const GIT = "git";
const RUN_COMMIT = "2222222222222222222222222222222222222222";
const CHART_LOCK = "/checkout/platform-charts.lock.json";
const TEMPLATE_LOCK = "/checkout/template-images.lock.json";
const TAGGED_SIGNER =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.72.0";
const MAIN_SIGNER =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/heads/main";

const fenceOn = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": true },
}) as unknown as Repository;

const fenceOff = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": false },
}) as unknown as Repository;

const locks = { chartLock: CHART_LOCK, templateLock: TEMPLATE_LOCK };

function lockText(signer: string): string {
  return JSON.stringify({
    version: 1,
    authorizedSigners: [signer],
    entries: {},
  });
}

function digestOf(text: string): string {
  return `sha256:${createHash("sha256").update(text).digest("hex")}`;
}

function gitRunner(options: { describe?: CommandError | string }) {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command !== "git") {
      throw new Error(`unexpected call: ${command} ${args.join(" ")}`);
    }
    if (args[0] === "rev-parse") {
      return { stdout: `${RUN_COMMIT}\n`, stderr: "", code: 0 };
    }
    if (options.describe instanceof CommandError) {
      throw options.describe;
    }
    if (typeof options.describe === "string") {
      return { stdout: `${options.describe}\n`, stderr: "", code: 0 };
    }
    throw new Error(`unexpected git call: git ${args.join(" ")}`);
  });
  return { runner: { run } as unknown as Runner, run };
}

function readLocks(texts: Record<string, string>): void {
  vi.mocked(readFile).mockImplementation((async (path: string) => {
    if (path in texts) {
      return texts[path];
    }
    throw Object.assign(new Error(`ENOENT: no such file ${path}`), {
      code: "ENOENT",
    });
  }) as unknown as typeof readFile);
}

test("reads the commit of the run, the release tag of the chart lock, and one digest per loaded lock", async () => {
  const chartText = lockText(TAGGED_SIGNER);
  const templateText = lockText(TAGGED_SIGNER);
  readLocks({ [CHART_LOCK]: chartText, [TEMPLATE_LOCK]: templateText });
  const { runner, run } = gitRunner({});
  await expect(readRunVersion(fenceOn, runner, locks)).resolves.toEqual({
    commit: RUN_COMMIT,
    tag: "v0.72.0",
    lockDigests: [
      {
        asset: "platform-charts.lock.json",
        digest: digestOf(chartText),
        signer: TAGGED_SIGNER,
      },
      {
        asset: "template-images.lock.json",
        digest: digestOf(templateText),
        signer: TAGGED_SIGNER,
      },
    ],
  });
  expect(run.mock.calls.map(([, args]) => args[0])).toEqual(["rev-parse"]);
});

test("takes the release tag from the checkout when no loaded lock names one", async () => {
  readLocks({ [CHART_LOCK]: lockText(MAIN_SIGNER) });
  const { runner, run } = gitRunner({ describe: "v0.73.0" });
  const input = await readRunVersion(fenceOn, runner, {
    chartLock: CHART_LOCK,
    templateLock: undefined,
  });
  expect(input?.tag).toBe("v0.73.0");
  expect(run).toHaveBeenCalledWith(
    GIT,
    ["describe", "--tags", "--exact-match", "HEAD"],
    expect.anything(),
  );
});

test("refuses when no loaded lock names a tag and the checkout is at no tag, and names the checkout fix", async () => {
  readLocks({ [CHART_LOCK]: lockText(MAIN_SIGNER) });
  const { runner } = gitRunner({
    describe: new CommandError(GIT, ["describe"], {
      stdout: "",
      stderr: "fatal: no tag exactly matches 'abc'",
      code: 128,
    }),
  });
  await expect(
    readRunVersion(fenceOn, runner, {
      chartLock: CHART_LOCK,
      templateLock: undefined,
    }),
  ).rejects.toThrow(
    "platform up cannot name the release tag for the version record: no loaded lock names a release tag, and the checkout is at no tag. Check out the release tag, such as git checkout v1.2.3, then rerun platform up.",
  );
});

test("refuses an unreadable lock before the run, and names the lock path and the fix", async () => {
  readLocks({});
  const { runner } = gitRunner({});
  await expect(readRunVersion(fenceOn, runner, locks)).rejects.toThrow(
    `the lock ${CHART_LOCK} is unreadable: ENOENT: no such file ${CHART_LOCK}. platform up cannot record the version without it. Pass the platform-charts.lock.json attached to the release, then rerun platform up.`,
  );
});

test("refuses a lock that is not JSON before the run, and names the lock path and the fix", async () => {
  readLocks({ [CHART_LOCK]: "this is not json" });
  const { runner } = gitRunner({});
  const message = await readRunVersion(fenceOn, runner, {
    chartLock: CHART_LOCK,
    templateLock: undefined,
  }).then(
    () => "",
    (error: Error) => error.message,
  );
  expect(message).toContain(
    `the lock ${CHART_LOCK} is not JSON, so platform up cannot record its digest:`,
  );
  expect(message).toContain(
    "Pass the platform-charts.lock.json attached to the release, then rerun platform up.",
  );
});

test("reads nothing and runs no git call while the flag is off", async () => {
  const { runner, run } = gitRunner({});
  await expect(
    readRunVersion(fenceOff, runner, locks),
  ).resolves.toBeUndefined();
  expect(run).not.toHaveBeenCalled();
  expect(readFile).not.toHaveBeenCalled();
});
