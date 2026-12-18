import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import { fetchCharts, thirdPartyCharts } from "./fetch-charts.js";
import { chartCacheLockFile } from "./chart-cache.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn(),
  mkdtemp: vi.fn(),
  readFile: vi.fn(),
  rename: vi.fn(),
  rm: vi.fn(),
}));

const cache = "/cache";
const scratch = "/cache/.fetch-1";
const pulled = Buffer.from("pulled chart bytes");
const sha256 = createHash("sha256").update(pulled).digest("hex");
const ociRepository = "oci://quay.io/jetstack/charts/cert-manager";
const chartRepository = "https://open-policy-agent.github.io/gatekeeper/charts";

function lockWith(charts: unknown[]): string {
  return JSON.stringify({ charts });
}

const cert = {
  component: "cert-manager",
  chart: "cert-manager",
  repository: ociRepository,
  version: "1.21.3",
  sha256,
};
const gatekeeper = {
  component: "gatekeeper",
  chart: "gatekeeper",
  repository: chartRepository,
  version: "3.23.1",
  sha256,
};

const repository = {
  ...fakeRepository({}, "/repo"),
  catalog: {
    components: [
      fakeComponent({
        name: "cert-manager",
        kind: "helm",
        chart: "cert-manager",
        repository: ociRepository,
        version: "cert-manager",
      }),
      fakeComponent({
        name: "gatekeeper",
        kind: "helm",
        chart: "gatekeeper",
        repository: chartRepository,
        version: "gatekeeper",
      }),
      fakeComponent({
        name: "sealed-secrets",
        kind: "helm",
        chart: "sealed-secrets",
        repository: "oci://registry-1.docker.io/bitnamicharts/sealed-secrets",
        version: "sealed-secrets",
        archive: { path: "infra/catalog/charts/sealed.tgz", sha256 },
      }),
      fakeComponent({
        name: "reference",
        kind: "local-chart",
        chart: "infra/charts/reference",
        version: "local",
      }),
    ],
  },
  versions: {
    components: {
      "cert-manager": "v1.21.3",
      gatekeeper: "3.23.1",
      "sealed-secrets": "2.22.0",
    },
  },
} as unknown as ReturnType<typeof fakeRepository>;

function files(lock: string, archives: Record<string, Buffer | Error>) {
  return async (file: string) => {
    if (file === `/repo/${chartCacheLockFile}`) {
      return lock;
    }
    const content = archives[file];
    if (content instanceof Error) {
      throw content;
    }
    if (content === undefined) {
      throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    }
    return content;
  };
}

function setUp(lock: string, archives: Record<string, Buffer | Error> = {}) {
  vi.mocked(mkdtemp).mockResolvedValue(scratch);
  vi.mocked(readFile).mockImplementation(files(lock, archives) as never);
  return fakeRunner();
}

test("the catalog's third-party charts are the helm components without a committed archive", () => {
  expect(thirdPartyCharts(repository)).toEqual([
    {
      component: "cert-manager",
      chart: "cert-manager",
      repository: ociRepository,
      version: "1.21.3",
    },
    {
      component: "gatekeeper",
      chart: "gatekeeper",
      repository: chartRepository,
      version: "3.23.1",
    },
  ]);
});

test("an OCI chart is pulled by its repository URL at its catalog version into a scratch directory", async () => {
  const { runner, run } = setUp(lockWith([cert, gatekeeper]), {
    [`${scratch}/cert-manager-1.21.3.tgz`]: pulled,
    [`${scratch}/gatekeeper-3.23.1.tgz`]: pulled,
  });
  await fetchCharts(repository, runner, cache);
  expect(run).toHaveBeenCalledWith(
    "helm",
    ["pull", ociRepository, "--version", "1.21.3", "--destination", scratch],
    expect.anything(),
  );
});

test("a chart in a chart repository is pulled by name from that repository", async () => {
  const { runner, run } = setUp(lockWith([cert, gatekeeper]), {
    [`${scratch}/cert-manager-1.21.3.tgz`]: pulled,
    [`${scratch}/gatekeeper-3.23.1.tgz`]: pulled,
  });
  await fetchCharts(repository, runner, cache);
  expect(run).toHaveBeenCalledWith(
    "helm",
    [
      "pull",
      "gatekeeper",
      "--repo",
      chartRepository,
      "--version",
      "3.23.1",
      "--destination",
      scratch,
    ],
    expect.anything(),
  );
});

test("a chart already in the cache that matches the lock is kept, and nothing is pulled for it", async () => {
  const { runner, run } = setUp(lockWith([cert, gatekeeper]), {
    [`${cache}/cert-manager-1.21.3.tgz`]: pulled,
    [`${cache}/gatekeeper-3.23.1.tgz`]: pulled,
  });
  await fetchCharts(repository, runner, cache);
  expect(run).not.toHaveBeenCalled();
});

test("a pulled archive whose sha256 differs from the lock is refused, and no file is written to the cache", async () => {
  const other = Buffer.from("tampered chart bytes");
  const { runner } = setUp(lockWith([cert, gatekeeper]), {
    [`${scratch}/cert-manager-1.21.3.tgz`]: other,
  });
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    `The chart cert-manager 1.21.3 pulled from ${ociRepository} has sha256 ${createHash("sha256").update(other).digest("hex")}, but infra/catalog/chart-cache.lock.json records ${sha256}. Nothing was written to the cache. Check the chart's OCI digest in infra/catalog/compatibility.md. To accept a deliberate upgrade, record the new version and sha256 in the lock; otherwise pin the version back in infra/catalog/versions.yaml.`,
  );
  expect(rename).not.toHaveBeenCalled();
  expect(rm).toHaveBeenCalledWith(scratch, { recursive: true, force: true });
});

test("a lock that drifts from the catalog is refused before anything is pulled", async () => {
  const { runner, run } = setUp(lockWith([{ ...cert, version: "1.21.2" }]));
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    "cert-manager is pinned to 1.21.3 in infra/catalog/versions.yaml, but infra/catalog/chart-cache.lock.json records 1.21.2.",
  );
  expect(run).not.toHaveBeenCalled();
});

test("a retry replaces a cached archive whose sha256 does not match the lock with a pulled one that matches", async () => {
  const { runner, run } = setUp(lockWith([cert, gatekeeper]), {
    [`${cache}/cert-manager-1.21.3.tgz`]: Buffer.from("damaged bytes"),
    [`${cache}/gatekeeper-3.23.1.tgz`]: pulled,
    [`${scratch}/cert-manager-1.21.3.tgz`]: pulled,
  });
  await fetchCharts(repository, runner, cache);
  expect(run).toHaveBeenCalledWith(
    "helm",
    ["pull", ociRepository, "--version", "1.21.3", "--destination", scratch],
    expect.anything(),
  );
  expect(rename).toHaveBeenCalledWith(
    `${scratch}/cert-manager-1.21.3.tgz`,
    `${cache}/cert-manager-1.21.3.tgz`,
  );
});

test("a failed helm pull names the chart, its version and its repository, says to check network access and install helm, and says a rerun is safe", async () => {
  const { runner, run } = setUp(lockWith([cert, gatekeeper]));
  run.mockRejectedValueOnce(new Error("spawn helm ENOENT"));
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    `Could not pull the chart cert-manager 1.21.3 from ${ociRepository} with helm. Check network access to ${ociRepository}, and install helm if the helm command is missing. Nothing was written to the cache, so a rerun is safe. Cause: spawn helm ENOENT`,
  );
});

test("a helm pull that writes no archive names the chart, its version and its repository, and says a rerun is safe", async () => {
  const { runner } = setUp(lockWith([cert, gatekeeper]));
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    `Could not pull the chart cert-manager 1.21.3 from ${ociRepository} with helm.`,
  );
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    "so a rerun is safe",
  );
});

test("a chart-cache lock that is not valid JSON is refused, naming the lock file and saying to restore it with git checkout", async () => {
  const { runner, run } = setUp("{ not json");
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    "infra/catalog/chart-cache.lock.json is not valid JSON. Restore it with git checkout -- infra/catalog/chart-cache.lock.json, then rerun.",
  );
  expect(run).not.toHaveBeenCalled();
});

test("a chart-cache lock with no charts array is refused, naming the lock file and saying to restore it with git checkout", async () => {
  const { runner, run } = setUp(JSON.stringify({ version: 1 }));
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    "infra/catalog/chart-cache.lock.json has no charts array. Restore it with git checkout -- infra/catalog/chart-cache.lock.json, then rerun.",
  );
  expect(run).not.toHaveBeenCalled();
});

test("a chart-cache lock that cannot be read is refused, naming the lock file and saying to restore it with git checkout", async () => {
  const { runner, run } = setUp(lockWith([cert, gatekeeper]));
  vi.mocked(readFile).mockRejectedValueOnce(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    "infra/catalog/chart-cache.lock.json cannot be read: permission denied. Restore it with git checkout -- infra/catalog/chart-cache.lock.json, then rerun.",
  );
  expect(run).not.toHaveBeenCalled();
});

test("a cached archive that cannot be read, for a reason other than a missing file, is refused naming the chart, its version and the cache file", async () => {
  const { runner, run } = setUp(lockWith([cert, gatekeeper]));
  vi.mocked(readFile)
    .mockResolvedValueOnce(lockWith([cert, gatekeeper]) as never)
    .mockRejectedValueOnce(
      Object.assign(new Error("permission denied"), { code: "EACCES" }),
    );
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    "Could not read the cached copy of the chart cert-manager 1.21.3 in the cache file /cache/cert-manager-1.21.3.tgz: permission denied. Fix the permissions of the cache folder /cache, then rerun. A rerun is safe: nothing is written to the cache until a chart matches the lock.",
  );
  expect(run).not.toHaveBeenCalled();
});

test("a cache folder that cannot be created is refused, naming the folder and saying to fix its permissions and rerun", async () => {
  const { runner, run } = setUp(lockWith([cert, gatekeeper]));
  vi.mocked(mkdir).mockRejectedValueOnce(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    "Could not create the cache folder /cache: permission denied. Fix the permissions of its parent folder, then rerun. A rerun is safe: nothing is written to the cache until a chart matches the lock.",
  );
  expect(run).not.toHaveBeenCalled();
});

test("a scratch folder that cannot be created is refused, naming the chart, its version and the cache file", async () => {
  const { runner, run } = setUp(lockWith([cert, gatekeeper]));
  vi.mocked(mkdtemp).mockRejectedValueOnce(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    "Could not create a scratch folder for the chart cert-manager 1.21.3 in the cache file /cache/cert-manager-1.21.3.tgz: permission denied. Fix the permissions of the cache folder /cache, then rerun. A rerun is safe: nothing is written to the cache until a chart matches the lock.",
  );
  expect(run).not.toHaveBeenCalled();
});

test("a pulled archive that cannot be moved into the cache is refused, naming the chart, its version and the cache file", async () => {
  const { runner } = setUp(lockWith([cert, gatekeeper]), {
    [`${scratch}/cert-manager-1.21.3.tgz`]: pulled,
  });
  vi.mocked(rename).mockRejectedValueOnce(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    "Could not move the pulled archive for the chart cert-manager 1.21.3 into the cache file /cache/cert-manager-1.21.3.tgz: permission denied. Fix the permissions of the cache folder /cache, then rerun. A rerun is safe: nothing is written to the cache until a chart matches the lock.",
  );
});

test("a failed pull whose scratch folder also cannot be removed reports the pull error first and names the scratch folder that was left", async () => {
  const { runner, run } = setUp(lockWith([cert, gatekeeper]));
  run.mockRejectedValueOnce(new Error("spawn helm ENOENT"));
  vi.mocked(rm).mockRejectedValueOnce(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    `Could not pull the chart cert-manager 1.21.3 from ${ociRepository} with helm. Check network access to ${ociRepository}, and install helm if the helm command is missing. Nothing was written to the cache, so a rerun is safe. Cause: spawn helm ENOENT. Cleaning up the scratch folder ${scratch} also failed: permission denied. Remove that folder by hand, then rerun.`,
  );
});

test("a successful fetch whose scratch folder cannot be removed is refused, naming the chart and the scratch folder", async () => {
  const { runner } = setUp(lockWith([cert, gatekeeper]), {
    [`${scratch}/cert-manager-1.21.3.tgz`]: pulled,
  });
  vi.mocked(rm).mockRejectedValueOnce(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );
  await expect(fetchCharts(repository, runner, cache)).rejects.toThrow(
    `Could not remove the scratch folder ${scratch} left by the chart cert-manager 1.21.3 after its cache file /cache/cert-manager-1.21.3.tgz was written: permission denied. Remove that folder by hand, then rerun. The cache file matches the lock, so a rerun is safe.`,
  );
});
