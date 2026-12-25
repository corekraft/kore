import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { fakeRepository } from "./platform-support.js";
import { checkVersionFence } from "./version-fence-up.js";
import { writeVersionRecord } from "./version-fence-write.js";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
vi.mock("./probe.js", () => ({
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

const RECORDED = "1111111111111111111111111111111111111111";
const RUN_COMMIT = "2222222222222222222222222222222222222222";
const RECORD = "kore-platform-version";

const fenceOn = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": true },
}) as unknown as Repository;

const markerText = `by: release owner\nreason: nonprod was reset after a fork\nrecordedCommit: ${RECORDED}\n`;

const ok = (stdout = "") => ({ stdout, stderr: "", code: 0 });

function clusterRunner() {
  const cluster = {
    resourceVersion: "7",
    data: {
      commit: RECORDED,
      tag: "v0.80.0",
      lockDigests: "[]",
      generation: "4",
    } as Record<string, string>,
  };
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command !== "kubectl") {
      throw new Error(`unexpected call: ${command} ${args.join(" ")}`);
    }
    if (args[4] === "get") {
      return ok(
        JSON.stringify({
          metadata: { resourceVersion: cluster.resourceVersion },
          data: cluster.data,
        }),
      );
    }
    if (args[4] === "patch") {
      const patch = JSON.parse(args[args.indexOf("--patch") + 1] ?? "{}");
      if (patch.metadata.resourceVersion !== cluster.resourceVersion) {
        throw new CommandError("kubectl", args, {
          stdout: "",
          stderr: `Operation cannot be fulfilled on configmaps "${RECORD}": the object has been modified`,
          code: 1,
        });
      }
      cluster.resourceVersion = "8";
      cluster.data = patch.data;
      return ok();
    }
    throw new Error(`unexpected kubectl call: ${args.join(" ")}`);
  });
  return { runner: { run } as unknown as Runner, run, cluster };
}

test("a reset marker lets a run with an older commit past the check, and the write sets generation plus one", async () => {
  vi.mocked(readFile).mockResolvedValue(markerText);
  const { runner, run, cluster } = clusterRunner();

  const note = await checkVersionFence(fenceOn, runner);
  await writeVersionRecord(fenceOn, runner, {
    commit: RUN_COMMIT,
    tag: "v0.81.0",
    lockDigests: [],
  });

  expect(note).toContain(
    "the version record on nonprod is reset by release owner",
  );
  expect(run.mock.calls.some(([command]) => command === "git")).toBe(false);
  expect(cluster.data).toEqual({
    commit: RUN_COMMIT,
    tag: "v0.81.0",
    lockDigests: "[]",
    generation: "5",
  });
});
