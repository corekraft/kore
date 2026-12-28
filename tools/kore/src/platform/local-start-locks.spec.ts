import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { fetchNewestMainChartLock } from "./chart-lock-fetch.js";
import { fetchLocalStartLocks } from "./local-start-locks.js";

vi.mock("node:fs/promises");
vi.mock("./chart-lock-fetch.js");

const root = "/checkout";
const directory = `${root}/.kore/start-locks`;
const chartOutput = `${directory}/platform-charts.lock.json`;
const templateOutput = `${directory}/template-images.lock.json`;
const scratch = `${directory}/.fetch-`;
const sha = "2f3534a7bf402e3a847e5e9597fc59a4986266bc";
const digest =
  "sha256:50208d78350a7a160dec59a82df1499b6ca7da33e54c5eb11c97e342118e68bb";
const releaseView = "gh release view --json tagName,assets";
const releaseDownload = `gh release download v1.2.3 --pattern template-images.lock.json --dir ${scratch}`;
const release = JSON.stringify({
  tagName: "v1.2.3",
  assets: [{ name: "template-images.lock.json" }],
});
const substrateFlags = [
  "agent-substrate",
  "agent-runtime-service",
  "local-substrate-opening",
];
const allOn = Object.fromEntries(substrateFlags.map((flag) => [flag, true]));
const happy = { [releaseView]: release, [releaseDownload]: "" };
const chartByHand = `kore local fetch-lock --output ${chartOutput} --newest-on-main`;
const templateByHand =
  "gh release download --pattern template-images.lock.json --dir <directory>";

function scripted(replies: Record<string, string | Error>) {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    const key = [command, ...args].join(" ");
    const reply = replies[key];
    if (reply === undefined) {
      throw new Error(`unexpected command: ${key}`);
    }
    if (reply instanceof Error) {
      throw reply;
    }
    return { stdout: reply, stderr: "", code: 0 };
  });
  return { runner: { run } as unknown as Runner, run };
}

function repositoryWith(environment: Record<string, unknown>): Repository {
  return { root, environment } as unknown as Repository;
}

function koreLocal(flagsOff: string[] = []): Repository {
  return repositoryWith({
    name: "local",
    k3d: { clusterName: "kore-local" },
    features: Object.fromEntries(
      substrateFlags.map((flag) => [flag, !flagsOff.includes(flag)]),
    ),
  });
}

function stopsWith(promise: Promise<unknown>, message: string) {
  return expect(promise).rejects.toThrow(new Error(message));
}

let stderr: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  vi.mocked(mkdtemp).mockResolvedValue(scratch);
  vi.mocked(readFile).mockResolvedValue('{"version":1}\n' as never);
  vi.mocked(fetchNewestMainChartLock).mockResolvedValue({
    commit: sha,
    checkout: "e7a1c2b3d4f5061728394a5b6c7d8e9f00112233",
    path: chartOutput,
    artifact: `platform-charts.lock.json-${sha}`,
    runId: 44700515288,
    passedOver: 0,
  });
});

test("fetches no lock unless kore-local has all three substrate flags on, so kore-nonprod, kore-prod, another local cluster and a flag off start as before", async () => {
  const outside = [
    repositoryWith({ name: "nonprod", features: allOn }),
    repositoryWith({ name: "prod", features: allOn }),
    repositoryWith({
      name: "local",
      k3d: { clusterName: "other-cluster" },
      features: allOn,
    }),
    ...substrateFlags.map((flag) => koreLocal([flag])),
  ];
  for (const repository of outside) {
    const { runner, run } = scripted({});
    expect(await fetchLocalStartLocks(repository, runner, {})).toEqual({});
    expect(run).not.toHaveBeenCalled();
  }
  expect(fetchNewestMainChartLock).not.toHaveBeenCalled();
});

test("a lock the caller gives wins, and only the other lock is fetched", async () => {
  const chart = scripted(happy);
  expect(
    await fetchLocalStartLocks(koreLocal(), chart.runner, {
      chartLock: "given/platform-charts.lock.json",
    }),
  ).toEqual({
    chartLock: "given/platform-charts.lock.json",
    templateLock: templateOutput,
  });
  expect(fetchNewestMainChartLock).not.toHaveBeenCalled();

  const template = scripted({});
  expect(
    await fetchLocalStartLocks(koreLocal(), template.runner, {
      templateLock: "given/template-images.lock.json",
    }),
  ).toEqual({
    chartLock: chartOutput,
    templateLock: "given/template-images.lock.json",
  });
  expect(template.run).not.toHaveBeenCalled();
});

test("the newest main chart lock is written under the checkout's .kore, and the start names its commit, artifact, run and digest", async () => {
  const { runner } = scripted(happy);
  await fetchLocalStartLocks(koreLocal(), runner, {});
  expect(fetchNewestMainChartLock).toHaveBeenCalledWith(runner, {
    root,
    output: chartOutput,
  });
  expect(stderr).toHaveBeenCalledWith(
    `platform chart lock: main commit ${sha}, artifact platform-charts.lock.json-${sha}, run 44700515288, written to ${chartOutput}, ${digest}\n`,
  );
});

test("the template lock comes from the latest release, downloads beside the file in .kore, and the start names its tag and digest", async () => {
  const { runner, run } = scripted(happy);
  await fetchLocalStartLocks(koreLocal(), runner, {
    chartLock: "given/platform-charts.lock.json",
  });
  expect(
    run.mock.calls.map(([command, args]) => [command, ...args].join(" ")),
  ).toEqual([releaseView, releaseDownload]);
  expect(mkdtemp).toHaveBeenCalledWith(`${directory}/.fetch-`);
  expect(copyFile).toHaveBeenCalledWith(
    `${scratch}/template-images.lock.json`,
    templateOutput,
  );
  expect(rm).toHaveBeenCalledWith(scratch, { force: true, recursive: true });
  expect(stderr).toHaveBeenCalledWith(
    `template image lock: release v1.2.3, asset template-images.lock.json, written to ${templateOutput}, ${digest}\n`,
  );
});

test("a chart lock that cannot be fetched, or is not JSON, stops the start, removes the file, and names the file and the command that fetches it by hand", async () => {
  const given = { templateLock: "given/template-images.lock.json" };
  vi.mocked(fetchNewestMainChartLock).mockRejectedValueOnce(
    new Error("main chart lock: no usable artifact"),
  );
  await stopsWith(
    fetchLocalStartLocks(koreLocal(), scripted({}).runner, given),
    `platform-charts.lock.json at ${chartOutput} was not fetched: main chart lock: no usable artifact. Fetch it by hand with \`${chartByHand}\`, then pass it with --platform-chart-lock, or fix the cause and rerun.`,
  );
  expect(rm).toHaveBeenLastCalledWith(chartOutput, { force: true });

  vi.mocked(readFile).mockResolvedValueOnce("{" as never);
  await stopsWith(
    fetchLocalStartLocks(koreLocal(), scripted({}).runner, given),
    `platform-charts.lock.json at ${chartOutput} was not fetched: it is not JSON. Fetch it by hand with \`${chartByHand}\`, then pass it with --platform-chart-lock, or fix the cause and rerun.`,
  );
  expect(rm).toHaveBeenLastCalledWith(chartOutput, { force: true });
});

test("a template lock that cannot be fetched stops the start, removes the file, and names the file and the gh command that fetches it by hand", async () => {
  const given = { chartLock: "given/platform-charts.lock.json" };
  await stopsWith(
    fetchLocalStartLocks(
      koreLocal(),
      scripted({
        [releaseView]: JSON.stringify({
          tagName: "v1.2.3",
          assets: [{ name: "other.json" }],
        }),
      }).runner,
      given,
    ),
    `template-images.lock.json at ${templateOutput} was not fetched: release v1.2.3 has no template-images.lock.json asset. Fetch it by hand with \`${templateByHand}\`, then pass it with --platform-template-lock, or fix the cause and rerun.`,
  );
  const cause = new CommandError("gh", ["release", "view"], {
    stdout: "",
    stderr: "To use GitHub CLI, please run: gh auth login",
    code: 4,
  });
  await stopsWith(
    fetchLocalStartLocks(
      koreLocal(),
      scripted({ [releaseView]: cause }).runner,
      given,
    ),
    `template-images.lock.json at ${templateOutput} was not fetched: ${cause.message}. Fetch it by hand with \`${templateByHand}\`, then pass it with --platform-template-lock, or fix the cause and rerun.`,
  );
  expect(rm).toHaveBeenCalledWith(templateOutput, { force: true });
});
