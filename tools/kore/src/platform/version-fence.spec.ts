import { describe, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { checkVersionFence, versionFenceApplies } from "./version-fence.js";
import { fakeRepository } from "./platform-support.js";

const RECORDED = "1111111111111111111111111111111111111111";
const HEAD = "2222222222222222222222222222222222222222";
const UNKNOWN = "3333333333333333333333333333333333333333";

type Scenario = {
  record?: string | "missing" | "silent";
  releases?: string | "silent";
  fetch?: "fail";
  known?: string[];
  ancestor?: boolean;
};

function recordJSON(commit: string): string {
  return JSON.stringify({
    data: { commit, tag: "v1", lockDigests: "{}", generation: "7" },
  });
}

function failure(
  command: string,
  args: readonly string[],
  stderr: string,
  code = 1,
) {
  return new CommandError(command, args, { stdout: "", stderr, code });
}

function ok(stdout = ""): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function readRecord(scenario: Scenario, args: readonly string[]): RunResult {
  if (scenario.record === "silent") {
    throw failure(
      "kubectl",
      args,
      "Unable to connect to the server: i/o timeout",
    );
  }
  if (scenario.record === undefined || scenario.record === "missing") {
    throw failure(
      "kubectl",
      args,
      'Error from server (NotFound): configmaps "kore-platform-version" not found',
    );
  }
  return ok(scenario.record);
}

function listReleases(scenario: Scenario, args: readonly string[]): RunResult {
  if (scenario.releases === "silent") {
    throw failure("helm", args, "Kubernetes cluster unreachable");
  }
  return ok(scenario.releases ?? "[]");
}

function gitCommand(scenario: Scenario, args: readonly string[]): RunResult {
  if (args[0] === "fetch") {
    if (scenario.fetch === "fail") {
      throw failure("git", args, "fatal: unable to access origin", 128);
    }
    return ok();
  }
  if (args[0] === "rev-parse") {
    return ok(`${HEAD}\n`);
  }
  if (args[0] === "cat-file") {
    const commit = (args[2] ?? "").replace(/\^\{commit\}$/, "");
    if (!(scenario.known ?? [RECORDED, HEAD]).includes(commit)) {
      throw failure("git", args, "fatal: Not a valid object name", 128);
    }
    return ok();
  }
  if (scenario.ancestor === false) {
    throw failure("git", args, "", 1);
  }
  return ok();
}

function cluster(scenario: Scenario) {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    switch (command) {
      case "kubectl":
        return readRecord(scenario, args);
      case "helm":
        return listReleases(scenario, args);
      case "git":
        return gitCommand(scenario, args);
      default:
        throw new Error(`unexpected call: ${command} ${args.join(" ")}`);
    }
  });
  const runner: Runner = { run };
  return { runner, run };
}

const catalog = {
  components: [
    { name: "kore-platform-config", namespace: "kore-system", kind: "chart" },
  ],
};
const nonprod = {
  ...fakeRepository({ name: "nonprod", kubeContext: "kore-nonprod" }),
  catalog,
} as unknown as Repository;

describe("the version fence of platform up", () => {
  test("passes a run from the recorded commit", async () => {
    const { runner } = cluster({ record: recordJSON(HEAD), known: [HEAD] });
    await expect(checkVersionFence(nonprod, runner)).resolves.toBeUndefined();
  });

  test("passes a run from a commit that descends from the recorded commit", async () => {
    const { runner } = cluster({ record: recordJSON(RECORDED) });
    await expect(checkVersionFence(nonprod, runner)).resolves.toBeUndefined();
  });

  test("refuses a run from an older commit, and names both commits and the fix", async () => {
    const { runner } = cluster({
      record: recordJSON(RECORDED),
      ancestor: false,
    });
    const error = await checkVersionFence(nonprod, runner).catch((e) => e);
    expect(error.message).toContain(HEAD);
    expect(error.message).toContain(RECORDED);
    expect(error.message).toContain("git fetch origin main");
  });

  test("refuses when the cluster does not answer, and names the kubeconfig fix", async () => {
    const { runner } = cluster({ record: "silent" });
    const error = await checkVersionFence(nonprod, runner).catch((e) => e);
    expect(error.message).toContain("kore-nonprod did not answer");
    expect(error.message).toContain("kubeconfig context");
  });

  test("refuses a missing record on a cluster that holds kore-owned releases, and names the release owner fix", async () => {
    const { runner } = cluster({
      record: "missing",
      releases: JSON.stringify([
        { name: "kore-platform-config", namespace: "kore-system" },
      ]),
    });
    const error = await checkVersionFence(nonprod, runner).catch((e) => e);
    expect(error.message).toContain("kore-platform-version");
    expect(error.message).toContain(
      "Ask the release owner for the record-reset step",
    );
  });

  test("lets a new empty cluster with no record go on, with one line that says so", async () => {
    const { runner } = cluster({ record: "missing", releases: "[]" });
    const note = await checkVersionFence(nonprod, runner);
    expect(note).toMatch(/no record/);
    expect(note).not.toContain("\n");
  });

  test("refuses when the fetch of origin main fails, and names the fetch fix", async () => {
    const { runner } = cluster({ record: recordJSON(RECORDED), fetch: "fail" });
    const error = await checkVersionFence(nonprod, runner).catch((e) => e);
    expect(error.message).toContain("git fetch origin main failed");
  });

  test("refuses a recorded commit that is unknown after the fetch, and names the fix", async () => {
    const { runner } = cluster({ record: recordJSON(UNKNOWN), known: [HEAD] });
    const error = await checkVersionFence(nonprod, runner).catch((e) => e);
    expect(error.message).toContain(UNKNOWN);
    expect(error.message).toContain("rerun from a checkout at or after");
  });

  test("writes nothing to the cluster: it only reads the record and the releases", async () => {
    const { runner, run } = cluster({ record: recordJSON(RECORDED) });
    await checkVersionFence(nonprod, runner);
    const kubectlCalls = run.mock.calls.filter(
      ([command]) => command === "kubectl",
    );
    for (const [, args] of kubectlCalls) {
      expect(args).toContain("get");
    }
    expect(run.mock.calls.map(([command]) => command)).not.toContain("apply");
  });
});

test("runs no check in an overlay other than kore-nonprod and kore-prod", async () => {
  const local = fakeRepository({ name: "local" });
  const { runner, run } = cluster({ record: recordJSON(RECORDED) });
  await expect(checkVersionFence(local, runner)).resolves.toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("the fence applies only to the nonprod and prod overlays", () => {
  expect(versionFenceApplies(nonprod)).toBe(true);
  expect(versionFenceApplies(fakeRepository({ name: "prod" }))).toBe(true);
  expect(versionFenceApplies(fakeRepository({ name: "vps" }))).toBe(false);
});

test("counts only the releases that the catalog lists, so a fresh k3s with its own releases goes on", async () => {
  const { runner } = cluster({
    record: "missing",
    releases: JSON.stringify([{ name: "traefik", namespace: "kube-system" }]),
  });
  const note = await checkVersionFence(nonprod, runner);
  expect(note).toMatch(/no record/);
});
