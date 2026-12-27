import { beforeEach, expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { composeConfigDeliveryReleaseValues } from "./config-delivery-release-values.js";

const root = "/repo";
const commit = "9f3c2ab";
const overlay = "infra/environments/nonprod/environment.yaml";
const valuesFile = "infra/environments/nonprod/values/config-delivery.yaml";
const GIT = "git";

function environmentNamed(
  name: string,
  composerFlag = true,
  renderSkipsFlag = true,
): { name: string; features: Record<string, boolean> } {
  return {
    name,
    features: {
      "config-delivery-composer": composerFlag,
      "render-skips-flag-off": renderSkipsFlag,
    },
  };
}

const nonprod = environmentNamed("nonprod");

function gitFailure(stderr: string): CommandError {
  return new CommandError(GIT, ["-C", root, "show"], {
    stdout: "",
    stderr,
    code: 128,
  });
}

function runnerServing(
  files: Record<string, string>,
): Runner & { run: ReturnType<typeof vi.fn> } {
  const run = vi.fn(async (_command: string, args: string[]) => {
    const target = args.at(-1) ?? "";
    const path = target.slice(target.indexOf(":") + 1);
    if (!(path in files)) {
      throw gitFailure(`fatal: path '${path}' does not exist in '${commit}'\n`);
    }
    return { stdout: files[path], stderr: "", exitCode: 0 };
  });
  return { run } as unknown as Runner & { run: ReturnType<typeof vi.fn> };
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("composes nothing and runs no git while config-delivery-composer is off in the environment", async () => {
  const runner = runnerServing({});
  const composed = await composeConfigDeliveryReleaseValues(
    {
      root,
      environment: environmentNamed("nonprod", false),
      commit,
      runtimeValues: [],
    },
    runner,
  );
  expect(composed).toBeUndefined();
  expect(runner.run).not.toHaveBeenCalled();
});

test("composes the release values of kore-config-delivery from the files that git holds at the commit", async () => {
  const runner = runnerServing({
    [overlay]: JSON.stringify({
      componentValues: { "kore-config-delivery": [valuesFile] },
    }),
    [valuesFile]: "replicas: 2\n",
  });
  const composed = await composeConfigDeliveryReleaseValues(
    { root, environment: nonprod, commit, runtimeValues: [] },
    runner,
  );
  expect(composed).toEqual(["replicas: 2\n"]);
  expect(vi.mocked(runner.run).mock.calls[1]).toEqual([
    "git",
    ["-C", root, "show", `${commit}:${valuesFile}`],
  ]);
});

test.each(["acmeDns01", "suborgListeners", "backupFacts", "canaryProber"])(
  "refuses %s before git runs, because git does not hold it, and names the value",
  async (value) => {
    const runner = runnerServing({});
    await expect(
      composeConfigDeliveryReleaseValues(
        {
          root,
          environment: nonprod,
          commit,
          runtimeValues: [value as "acmeDns01"],
        },
        runner,
      ),
    ).rejects.toThrow(
      `releaseValues of kore-config-delivery cannot take "${value}": git does not hold it.`,
    );
    expect(runner.run).not.toHaveBeenCalled();
  },
);

test("refuses to compose while render-skips-flag-off is off, before git runs, and names the flag", async () => {
  const runner = runnerServing({});
  await expect(
    composeConfigDeliveryReleaseValues(
      {
        root,
        environment: environmentNamed("nonprod", true, false),
        commit,
        runtimeValues: [],
      },
      runner,
    ),
  ).rejects.toThrow(
    `render-skips-flag-off is off in nonprod; turn it on by running "harness flag activate render-skips-flag-off --environment nonprod"`,
  );
  expect(runner.run).not.toHaveBeenCalled();
});

test("refuses a values file that the overlay lists but the commit lacks, naming the path and the commit", async () => {
  const runner = runnerServing({
    [overlay]: JSON.stringify({
      componentValues: { "kore-config-delivery": [valuesFile] },
    }),
  });
  await expect(
    composeConfigDeliveryReleaseValues(
      { root, environment: nonprod, commit, runtimeValues: [] },
      runner,
    ),
  ).rejects.toThrow(
    `${valuesFile} is listed for kore-config-delivery in ${overlay} but is not in commit ${commit} (git: fatal: path '${valuesFile}' does not exist in '${commit}'); commit ${valuesFile}, then rerun`,
  );
});

test("refuses a commit that git cannot find, and puts git's stderr in the message", async () => {
  const runner = {
    run: vi.fn(async () => {
      throw gitFailure("fatal: invalid object name 'abc1234'.\n");
    }),
  } as unknown as Runner;
  await expect(
    composeConfigDeliveryReleaseValues(
      { root, environment: nonprod, commit, runtimeValues: [] },
      runner,
    ),
  ).rejects.toThrow(
    `cannot read ${overlay} at commit ${commit} (git: fatal: invalid object name 'abc1234'.); fetch the commit into this checkout, then rerun`,
  );
});
