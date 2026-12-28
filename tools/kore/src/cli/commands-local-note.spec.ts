import { beforeEach, expect, test, vi } from "vitest";
import { measuredFlagsNote, withHostResolver } from "../local/index.js";
import { localCommand } from "./commands-local.js";
import type { ActionHandler } from "./context.js";
import { mutateAction } from "./context.js";
import { composeLocalDelivery } from "./local-chart-lock.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";

vi.mock("../images/index.js");
vi.mock("../local/index.js");
vi.mock("../security/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./local-chart-lock.js");
vi.mock("./output.js");

const repository = fakeRepository({ gateway: { name: "kore-gateway" } });
const runner = sharedRunner;
const NOTE =
  "Flags on in local under the measurement proof: review-delta. Their proofs are in infra/activations.yaml. Run `harness flag progress --environment local` to see each flag and its proof.\n";

function actionsOf(): Record<string, ActionHandler> {
  return vi.mocked(mutateAction).mock.calls.at(-1)![1];
}

beforeEach(() => {
  vi.mocked(measuredFlagsNote).mockClear();
  vi.mocked(mutateAction).mockResolvedValue(0);
  vi.mocked(withHostResolver).mockImplementation(
    async (_repository, _runner, work) => await work(),
  );
});

test("local up writes the measured flags note to stderr when it fails, then rethrows the first error", async () => {
  const context = fakeContext({ command: "local", action: "up", repository });
  const failure = new Error("drift");
  vi.mocked(composeLocalDelivery).mockRejectedValue(failure);
  vi.mocked(measuredFlagsNote).mockResolvedValue(NOTE);
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  await localCommand(context);
  await expect(actionsOf().up!(context, runner)).rejects.toBe(failure);
  expect(measuredFlagsNote).toHaveBeenCalledWith(
    repository.root,
    repository.environment.features,
  );
  expect(stderr).toHaveBeenCalledWith(NOTE);
  stderr.mockRestore();
});

test("local up writes no note when it fails with no measured flag, and rethrows the first error", async () => {
  const context = fakeContext({ command: "local", action: "up", repository });
  const failure = new Error("drift");
  vi.mocked(composeLocalDelivery).mockRejectedValue(failure);
  vi.mocked(measuredFlagsNote).mockResolvedValue(undefined);
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  await localCommand(context);
  await expect(actionsOf().up!(context, runner)).rejects.toBe(failure);
  expect(stderr).not.toHaveBeenCalled();
  stderr.mockRestore();
});

test("local up names no measured flag when it succeeds", async () => {
  const context = fakeContext({ command: "local", action: "up", repository });
  vi.mocked(composeLocalDelivery).mockResolvedValue(repository);
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  await localCommand(context);
  await actionsOf().up!(context, runner);
  expect(measuredFlagsNote).not.toHaveBeenCalled();
  expect(stderr).not.toHaveBeenCalled();
  stderr.mockRestore();
});
