import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import {
  composePlatformDelivery,
  platformUp,
  platformUpGated,
} from "../platform/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { fakeContext, fakeRepository, parsedArgs } from "./cli-support.js";
import { platformUpAction } from "./platform-up-action.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));
vi.mock("../platform/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../platform/index.js")>()),
  composePlatformDelivery: vi.fn(),
  platformUp: vi.fn(),
  platformUpGated: vi.fn(),
}));

const RECORDED = "3333333333333333333333333333333333333333";
const RUN_COMMIT = "2222222222222222222222222222222222222222";

type Cluster = {
  record?: string;
  recordState?: "missing" | "unreachable";
  releases?: string;
  checkoutHasRecord?: boolean;
};

const nonprodCatalog = {
  components: [{ kind: "chart", name: "gateway", namespace: "kore-system" }],
};

function nonprodRepository(): Repository {
  return {
    ...fakeRepository({ name: "nonprod", kubeContext: "kore-nonprod" }),
    catalog: nonprodCatalog,
  } as unknown as Repository;
}

const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });

function failure(args: readonly string[], stderr: string, code = 1) {
  return new CommandError("kubectl", args, { stdout: "", stderr, code });
}

function answerGit(cluster: Cluster, args: readonly string[]): RunResult {
  switch (args[0]) {
    case "fetch":
      return ok();
    case "rev-parse":
      return ok(`${RUN_COMMIT}\n`);
    case "cat-file":
      return ok();
    case "merge-base":
      if (cluster.checkoutHasRecord === false) {
        throw new CommandError("git", args, {
          stdout: "",
          stderr: "",
          code: 1,
        });
      }
      return ok();
    default:
      throw new Error(`unexpected git call: git ${args.join(" ")}`);
  }
}

function answerKubectl(cluster: Cluster, args: readonly string[]): RunResult {
  if (cluster.recordState === "unreachable") {
    throw failure(args, "The connection to the server was refused", 1);
  }
  if (cluster.recordState === "missing" || cluster.record === undefined) {
    throw failure(
      args,
      'Error from server (NotFound): configmaps "kore-platform-version" not found',
      1,
    );
  }
  return ok(JSON.stringify({ data: { commit: cluster.record } }));
}

function scriptedRunner(cluster: Cluster) {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command === "git") {
      return answerGit(cluster, args);
    }
    if (command === "kubectl") {
      return answerKubectl(cluster, args);
    }
    if (command === "helm") {
      return ok(cluster.releases ?? "[]");
    }
    throw new Error(`unexpected call: ${command} ${args.join(" ")}`);
  });
  return { runner: { run } as unknown as Runner, run };
}

function fenceOn(on: boolean): void {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => on && flag === "platform-up-version-fence",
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(composePlatformDelivery).mockImplementation(
    async (repository) => repository,
  );
  vi.mocked(platformUpGated).mockImplementation(async ({ up }) => {
    await up({ onHost: false });
  });
});

test("refuses platform up from a checkout without the recorded commit, and names both commits and the fetch fix", async () => {
  fenceOn(true);
  const { runner } = scriptedRunner({
    record: RECORDED,
    checkoutHasRecord: false,
  });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository: nonprodRepository(),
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
  fenceOn(true);
  const { runner } = scriptedRunner({
    recordState: "missing",
    releases: JSON.stringify([{ name: "gateway", namespace: "kore-system" }]),
  });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository: nonprodRepository(),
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

test("refuses platform up when the cluster does not answer, and names the kubeconfig fix", async () => {
  fenceOn(true);
  const { runner } = scriptedRunner({ recordState: "unreachable" });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository: nonprodRepository(),
        parsed: parsedArgs({}),
      }),
      runner,
    ),
  );
  expect(message).toContain("kore-nonprod did not answer");
  expect(message).toContain(
    "Check the kubeconfig context kore-nonprod and that the cluster answers, then rerun platform up.",
  );
  expect(platformUpGated).not.toHaveBeenCalled();
});

test("runs platform up with no git, kubectl or helm call while the version fence flag is off", async () => {
  fenceOn(false);
  const { runner, run } = scriptedRunner({
    record: RECORDED,
    checkoutHasRecord: false,
  });
  await platformUpAction(
    fakeContext({
      command: "platform",
      action: "up",
      repository: nonprodRepository(),
      parsed: parsedArgs({}),
    }),
    runner,
  );
  expect(run).not.toHaveBeenCalled();
  expect(platformUpGated).toHaveBeenCalledTimes(1);
});
