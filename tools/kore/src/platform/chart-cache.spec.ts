import { expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import {
  cachedChartTarget,
  chartCachePath,
  ociChartPins,
  pullChart,
  pullPinnedCharts,
  type ChartPin,
} from "./chart-cache.js";
import { fakeComponent } from "./platform-support.js";

const sealedSecrets: ChartPin = {
  name: "sealed-secrets",
  repository: "oci://registry-1.docker.io/bitnamicharts/sealed-secrets",
  version: "2.22.0",
};
const certManager: ChartPin = {
  name: "cert-manager",
  repository: "oci://quay.io/jetstack/charts/cert-manager",
  version: "1.21.3",
};

function refused(stderr: string): CommandError {
  return new CommandError("helm", ["pull"], { stdout: "", stderr, code: 1 });
}

const tooMany =
  "Error: unexpected status from HEAD request to https://registry-1.docker.io/v2/bitnamicharts/sealed-secrets/manifests/2.22.0: 429 Too Many Requests";
const unauthorized =
  "Error: failed to authorize: failed to fetch anonymous token: unexpected status from GET request to https://auth.docker.io/token?scope=x: 401 Unauthorized";

function runnerAnswering(...answers: (Error | undefined)[]) {
  const run = vi.fn<Runner["run"]>(async () => {
    const answer = answers.shift();
    if (answer) {
      throw answer;
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  return { runner: { run } satisfies Runner, run };
}

function waits() {
  const wait = vi.fn(async (_milliseconds: number) => undefined);
  return { wait, lengths: () => wait.mock.calls.map(([ms]) => ms) };
}

test("a chart pull that answers 429 once and then succeeds passes after one wait", async () => {
  const { runner, run } = runnerAnswering(refused(tooMany));
  const { wait, lengths } = waits();
  await pullChart(runner, sealedSecrets, "/cache", { wait });
  expect(run).toHaveBeenCalledTimes(2);
  expect(run).toHaveBeenLastCalledWith(
    "helm",
    [
      "pull",
      "oci://registry-1.docker.io/bitnamicharts/sealed-secrets",
      "--version",
      "2.22.0",
      "--destination",
      "/cache",
    ],
    { capture: true },
  );
  expect(lengths()).toEqual([5_000]);
});

test("each wait between chart pull tries is twice as long as the one before", async () => {
  const { runner } = runnerAnswering(
    refused(unauthorized),
    refused(tooMany),
    refused("Error: response status code 503: service unavailable"),
  );
  const { wait, lengths } = waits();
  await pullChart(runner, sealedSecrets, "/cache", { wait });
  expect(wait).toHaveBeenCalledTimes(3);
  expect(lengths()).toEqual([5_000, 10_000, 20_000]);
});

test("a chart pull that answers 401 on every try fails after five tries and names the chart and the status", async () => {
  const { runner, run } = runnerAnswering(
    ...Array.from({ length: 9 }, () => refused(unauthorized)),
  );
  const { wait } = waits();
  await expect(
    pullChart(runner, sealedSecrets, "/cache", { wait }),
  ).rejects.toThrow(
    "Chart sealed-secrets 2.22.0 (oci://registry-1.docker.io/bitnamicharts/sealed-secrets) could not be pulled after 5 tries: HTTP 401. The registry refused an anonymous pull. Rerun the job in a few minutes; the charts that were pulled stay in the cache.",
  );
  expect(run).toHaveBeenCalledTimes(5);
  expect(wait).toHaveBeenCalledTimes(4);
});

test("a chart pull that answers 429 on every try fails after five tries and names the status", async () => {
  const { runner, run } = runnerAnswering(
    ...Array.from({ length: 9 }, () => refused(tooMany)),
  );
  await expect(
    pullChart(runner, sealedSecrets, "/cache", { wait: waits().wait }),
  ).rejects.toThrow(/could not be pulled after 5 tries: HTTP 429\./);
  expect(run).toHaveBeenCalledTimes(5);
});

test("a chart pull that answers 404 fails at once and names the status without a retry", async () => {
  const { runner, run } = runnerAnswering(
    refused(
      "Error: unexpected status from HEAD request to https://registry/v2/x/manifests/9.9.9: 404 Not Found",
    ),
  );
  const { wait } = waits();
  await expect(
    pullChart(runner, sealedSecrets, "/cache", { wait }),
  ).rejects.toThrow(
    "Chart sealed-secrets 2.22.0 (oci://registry-1.docker.io/bitnamicharts/sealed-secrets) could not be pulled: HTTP 404. Check the pinned version and the chart repository in infra/catalog.",
  );
  expect(run).toHaveBeenCalledTimes(1);
  expect(wait).not.toHaveBeenCalled();
});

test("a chart pull that fails with no HTTP status fails at once and quotes the helm message", async () => {
  const { runner, run } = runnerAnswering(
    refused("Error: dial tcp: lookup registry-1.docker.io: no such host"),
  );
  await expect(
    pullChart(runner, sealedSecrets, "/cache", { wait: waits().wait }),
  ).rejects.toThrow(
    "Chart sealed-secrets 2.22.0 (oci://registry-1.docker.io/bitnamicharts/sealed-secrets) could not be pulled: no HTTP status in the helm message `Error: dial tcp: lookup registry-1.docker.io: no such host`.",
  );
  expect(run).toHaveBeenCalledTimes(1);
});

test("a failure that is not a command failure is not retried", async () => {
  const { runner, run } = runnerAnswering(new Error("helm is not installed"));
  await expect(
    pullChart(runner, sealedSecrets, "/cache", { wait: waits().wait }),
  ).rejects.toThrow("helm is not installed");
  expect(run).toHaveBeenCalledTimes(1);
});

test("the cache path of a chart is its repository's last name and its version in the cache directory", () => {
  expect(chartCachePath("/cache", sealedSecrets)).toBe(
    "/cache/sealed-secrets-2.22.0.tgz",
  );
  expect(chartCachePath("/cache", certManager)).toBe(
    "/cache/cert-manager-1.21.3.tgz",
  );
});

test("pulling the pinned charts pulls only the charts that the cache lacks", async () => {
  const { runner, run } = runnerAnswering();
  const present = new Set(["/cache/cert-manager-1.21.3.tgz"]);
  await pullPinnedCharts(runner, [certManager, sealedSecrets], "/cache", {
    wait: waits().wait,
    exists: (path) => present.has(path) || run.mock.calls.length > 0,
  });
  expect(run.mock.calls.map(([, args]) => args[1])).toEqual([
    "oci://registry-1.docker.io/bitnamicharts/sealed-secrets",
  ]);
});

test("pulling the pinned charts names the chart whose file is missing after a pull", async () => {
  const { runner } = runnerAnswering();
  await expect(
    pullPinnedCharts(runner, [sealedSecrets], "/cache", {
      wait: waits().wait,
      exists: () => false,
    }),
  ).rejects.toThrow(
    "Chart sealed-secrets 2.22.0 was pulled but /cache/sealed-secrets-2.22.0.tgz does not exist. The chart name in its Chart.yaml differs from the last name of its repository.",
  );
});

test("a cached chart is the render target when its file exists", () => {
  expect(cachedChartTarget("/cache", sealedSecrets, () => true)).toBe(
    "/cache/sealed-secrets-2.22.0.tgz",
  );
});

test("a render with a chart cache refuses a chart that the cache lacks and names the command that fills it", () => {
  expect(() => cachedChartTarget("/cache", sealedSecrets, () => false)).toThrow(
    "The chart cache /cache has no sealed-secrets 2.22.0 at /cache/sealed-secrets-2.22.0.tgz. Run `npm --prefix tools/kore run charts:pull -- /cache` to fill it, or unset KORE_CHART_CACHE to render from the registry.",
  );
});

test("the pinned chart list holds each helm component that comes from an OCI repository with its version", () => {
  const components = [
    fakeComponent({
      name: "sealed-secrets",
      repository: sealedSecrets.repository,
      version: "sealed-secrets",
    }),
    fakeComponent({ name: "plain", repository: "https://charts.example" }),
    fakeComponent({
      name: "local",
      kind: "local-chart",
      repository: "oci://registry.example/local",
    }),
    fakeComponent({
      name: "cert-manager",
      repository: certManager.repository,
      version: "cert-manager",
    }),
    fakeComponent({ name: "unpinned", version: "none" }),
  ];
  const versions: Record<string, string> = {
    "sealed-secrets": "2.22.0",
    "cert-manager": "1.21.3",
  };
  expect(
    ociChartPins(components, (component) => versions[component.version]),
  ).toEqual([sealedSecrets, certManager]);
});
