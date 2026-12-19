import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import {
  composePlatformDelivery,
  platformUp,
  platformUpGated,
  readRunVersion,
  writeVersionRecord,
} from "../platform/index.js";
import { fakeContext, fakeRepository, parsedArgs } from "./cli-support.js";
import { platformUpAction } from "./platform-up-action.js";
import {
  RECORDED,
  RUN_COMMIT,
  scriptedRunner,
} from "./platform-up-version-fence-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));
vi.mock("../platform/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../platform/index.js")>()),
  composePlatformDelivery: vi.fn(),
  platformUp: vi.fn(),
  platformUpGated: vi.fn(),
  readRunVersion: vi.fn(),
  writeVersionRecord: vi.fn(),
}));

const nonprodCatalog = {
  components: [{ kind: "chart", name: "gateway", namespace: "kore-system" }],
};

function nonprodRepository(): Repository {
  return {
    ...fakeRepository({ name: "nonprod", kubeContext: "kore-nonprod" }),
    catalog: nonprodCatalog,
  } as unknown as Repository;
}

function fenceOn(on: boolean, repository: Repository): void {
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) =>
      on &&
      environment === repository.environment &&
      flag === "platform-up-version-fence",
  );
}

async function refusalOf(promise: Promise<void>): Promise<string> {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(Error);
  return (error as Error).message;
}

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(composePlatformDelivery).mockImplementation(
    async (repository) => repository,
  );
  vi.mocked(platformUpGated).mockImplementation(async ({ up }) => {
    await up({ onHost: false });
  });
  vi.mocked(readRunVersion).mockResolvedValue(undefined);
});

const runVersion = {
  commit: RUN_COMMIT,
  tag: "v0.72.0",
  lockDigests: [],
};

test("reads the run version before platform up and writes the version record after a good run", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  vi.mocked(readRunVersion).mockResolvedValue(runVersion);
  const { runner } = scriptedRunner({ record: RECORDED });
  await platformUpAction(
    fakeContext({
      command: "platform",
      action: "up",
      repository,
      parsed: parsedArgs({}),
    }),
    runner,
  );
  expect(readRunVersion).toHaveBeenCalledWith(repository, runner, {
    chartLock: undefined,
    templateLock: undefined,
  });
  expect(writeVersionRecord).toHaveBeenCalledWith(
    repository,
    runner,
    runVersion,
  );
  const readOrder = vi.mocked(readRunVersion).mock.invocationCallOrder[0] ?? 0;
  const runOrder = vi.mocked(platformUpGated).mock.invocationCallOrder[0] ?? 0;
  const writeOrder =
    vi.mocked(writeVersionRecord).mock.invocationCallOrder[0] ?? 0;
  expect(readOrder).toBeLessThan(runOrder);
  expect(runOrder).toBeLessThan(writeOrder);
});

test("leaves the version record unwritten when platform up fails", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  vi.mocked(readRunVersion).mockResolvedValue(runVersion);
  vi.mocked(platformUpGated).mockRejectedValue(
    new Error("the rollout was refused"),
  );
  const { runner } = scriptedRunner({ record: RECORDED });
  await expect(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository,
        parsed: parsedArgs({}),
      }),
      runner,
    ),
  ).rejects.toThrow("the rollout was refused");
  expect(writeVersionRecord).not.toHaveBeenCalled();
});

test("writes no version record while the version fence flag is off", async () => {
  const repository = nonprodRepository();
  fenceOn(false, repository);
  const { runner, run } = scriptedRunner({});
  await platformUpAction(
    fakeContext({
      command: "platform",
      action: "up",
      repository,
      parsed: parsedArgs({}),
    }),
    runner,
  );
  expect(readRunVersion).not.toHaveBeenCalled();
  expect(writeVersionRecord).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
  expect(platformUpGated).toHaveBeenCalledTimes(1);
});

test("refuses platform up from a checkout without the recorded commit, and names both commits and the fetch fix", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  const { runner } = scriptedRunner({
    record: RECORDED,
    checkoutHasRecord: false,
  });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository,
        parsed: parsedArgs({}),
      }),
      runner,
    ),
  );
  expect(message).toBe(
    `this checkout is at ${RUN_COMMIT}, which does not contain ${RECORDED}, the commit that nonprod records as applied. platform up refuses it, so it does not roll nonprod back. Fetch main with git fetch origin main, then rerun platform up from a checkout at or after ${RECORDED}.`,
  );
  expect(platformUpGated).not.toHaveBeenCalled();
  expect(platformUp).not.toHaveBeenCalled();
});

test("refuses a missing record on a cluster with kore-owned releases, and names the record-reset fix", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  const { runner } = scriptedRunner({
    recordState: "missing",
    releases: JSON.stringify([{ name: "gateway", namespace: "kore-system" }]),
  });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository,
        parsed: parsedArgs({}),
      }),
      runner,
    ),
  );
  expect(message).toBe(
    "the record kore-platform-version in kore-system is missing on nonprod, which already holds kore-owned releases. The version fence cannot tell which commit was applied. Ask the release owner for the record-reset step, then rerun platform up.",
  );
  expect(platformUpGated).not.toHaveBeenCalled();
});

test("refuses platform up when kubectl cannot reach the cluster, and names the kubeconfig fix", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  const { runner } = scriptedRunner({ recordState: "unreachable" });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository,
        parsed: parsedArgs({}),
      }),
      runner,
    ),
  );
  expect(message).toBe(
    "kore-nonprod did not answer: kubectl --context kore-nonprod get configmap kore-platform-version failed: kubectl --context kore-nonprod --namespace kore-system get configmap kore-platform-version --output json --request-timeout=10s failed (1): The connection to the server was refused. platform up cannot check the version fence without the cluster. Check the kubeconfig context kore-nonprod and that the cluster answers, then rerun platform up.",
  );
  expect(platformUpGated).not.toHaveBeenCalled();
});

test("refuses platform up when the record is missing and helm list fails, and names the kubeconfig fix", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  const { runner } = scriptedRunner({
    recordState: "missing",
    helmState: "unreachable",
  });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository,
        parsed: parsedArgs({}),
      }),
      runner,
    ),
  );
  expect(message).toBe(
    "helm list on kore-nonprod failed: helm list --all-namespaces --kube-context kore-nonprod --output json failed (1): Kubernetes cluster unreachable. platform up cannot check the version fence without the cluster. Check the kubeconfig context kore-nonprod and that the cluster answers, then rerun platform up.",
  );
  expect(platformUpGated).not.toHaveBeenCalled();
});

test("runs platform up with no git, kubectl or helm call while the version fence flag is off", async () => {
  const repository = nonprodRepository();
  fenceOn(false, repository);
  const { runner, run } = scriptedRunner({
    record: RECORDED,
    checkoutHasRecord: false,
  });
  await platformUpAction(
    fakeContext({
      command: "platform",
      action: "up",
      repository,
      parsed: parsedArgs({}),
    }),
    runner,
  );
  expect(run).not.toHaveBeenCalled();
  expect(platformUpGated).toHaveBeenCalledTimes(1);
});

test("prints that the version fence check did not run on local, and still runs platform up", async () => {
  const repository = fakeRepository({ name: "local" });
  fenceOn(true, repository);
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const { runner, run } = scriptedRunner({});
  await platformUpAction(
    fakeContext({
      command: "platform",
      action: "up",
      repository,
      parsed: parsedArgs({}),
    }),
    runner,
  );
  expect(log).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith(
    "version fence check did not run on local: it checks only nonprod and prod. platform up goes on without it.",
  );
  expect(run).not.toHaveBeenCalled();
  expect(platformUpGated).toHaveBeenCalledTimes(1);
});

test("prints the no-record note on a nonprod cluster with no record and no kore-owned release, and still runs platform up", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const { runner } = scriptedRunner({ recordState: "missing", releases: "[]" });
  await platformUpAction(
    fakeContext({
      command: "platform",
      action: "up",
      repository,
      parsed: parsedArgs({}),
    }),
    runner,
  );
  expect(log).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith(
    "no record kore-platform-version in kore-system on nonprod: the first record comes with the write of the next stage, and platform up goes on.",
  );
  expect(platformUpGated).toHaveBeenCalledTimes(1);
});
