import { expect, test, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { lanesProofDownRun } from "./down-run.js";
import { lanesProofCommand } from "./command.js";

const root = "/work/kore";
const file = `${root}/tools/kore/src/lanes-proof/compose.yaml`;
const compose = "docker-cli-plugin-docker-compose";

function fakeRunner() {
  const calls: string[] = [];
  const run = async (command: string, args: readonly string[]): Promise<RunResult> => {
    calls.push([command, ...args].join(" "));
    return { stdout: "", stderr: "", code: 0 };
  };
  return { runner: { run: vi.fn(run) } as Runner, calls };
}

test("down <run name> stops only that run, and removes no image", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofDownRun({ root, runner }, "lanes-proof-3f9a1c2d4e5f-a1b2c3");
  expect(calls).toEqual([
    `${compose} -p lanes-proof-3f9a1c2d4e5f-a1b2c3 -f ${file} down --volumes --remove-orphans`,
  ]);
});

test("the down command with a run name stops that run, and removes no image", async () => {
  const { runner, calls } = fakeRunner();
  await lanesProofCommand({
    action: "down",
    parsed: { positional: ["lanes-proof-3f9a1c2d4e5f-a1b2c3"], flags: new Map() },
    repository: { root },
    runner,
  });
  expect(calls).toEqual([
    `${compose} -p lanes-proof-3f9a1c2d4e5f-a1b2c3 -f ${file} down --volumes --remove-orphans`,
  ]);
});

test("down refuses a name that is not a run name, and stops nothing", async () => {
  const { runner, calls } = fakeRunner();
  await expect(lanesProofDownRun({ root, runner }, "lanes-proof")).rejects.toThrow(
    'No run named "lanes-proof". A run name starts with lanes-proof-, then the first twelve characters of the commit, a hyphen and six hex digits, like lanes-proof-3f9a1c2d4e5f-a1b2c3. lanes-proof alone is the project of the plain run that `kore lanes-proof up` starts: to stop that run, run `kore lanes-proof down` with no name. Otherwise run `kore lanes-proof down <run name>` with a run name.',
  );
  expect(calls).toEqual([]);
});
