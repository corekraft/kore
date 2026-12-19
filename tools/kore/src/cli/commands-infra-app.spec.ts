import { beforeEach, expect, test, vi } from "vitest";
import { appDown, appStatus, appUpRelease } from "../app/index.js";
import {
  fakeContext,
  fakeRepository,
  parsedArgs,
  sharedRunner,
} from "./cli-support.js";
import { appCommand } from "./commands-infra-app.js";
import { actionsOf, appContext } from "./commands-infra-support.js";
import { mutateAction } from "./context.js";
import { imageLockFlag } from "./image-lock-flag.js";
import { print } from "./output.js";

vi.mock("../app/index.js");
vi.mock("./context.js");
vi.mock("./image-lock-flag.js");
vi.mock("./output.js");

const repository = fakeRepository();
const runner = sharedRunner;

beforeEach(() => {
  vi.mocked(mutateAction).mockResolvedValue(0);
});

test("app commands refuse to run without an application name", async () => {
  const context = fakeContext({
    command: "app",
    action: "status",
    parsed: parsedArgs(),
  });
  await expect(appCommand(context)).rejects.toThrow(
    "application name is required",
  );
  expect(appStatus).not.toHaveBeenCalled();
});

test("app status prints the named application's status", async () => {
  vi.mocked(appStatus).mockResolvedValue({ status: "ready" } as never);
  expect(await appCommand(appContext("status", true))).toBe(0);
  expect(appStatus).toHaveBeenCalledWith(repository, runner, "reference");
  expect(print).toHaveBeenCalledWith({ status: "ready" }, true);
});

test("app up deploys the named release from its --image-lock, inside a mutation labelled with the application", async () => {
  vi.mocked(imageLockFlag).mockReturnValue("releases/images.lock.json");
  const context = appContext("up");
  await appCommand(context);
  expect(mutateAction).toHaveBeenCalledWith(
    expect.anything(),
    expect.any(Object),
    "app up reference",
  );
  await actionsOf().up!(context, runner);
  expect(imageLockFlag).toHaveBeenCalledWith(context.parsed, repository.root);
  expect(appUpRelease).toHaveBeenCalledWith(
    repository,
    runner,
    "reference",
    "releases/images.lock.json",
  );
});

test("app down writes each warning to stderr and prints what it retained", async () => {
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  vi.mocked(appDown).mockResolvedValue({
    retained: ["pvc-1"],
    warnings: ["w1"],
  } as never);
  const context = appContext("down");
  await appCommand(context);
  await actionsOf().down!(context, runner);
  expect(stderr).toHaveBeenCalledWith("warning: w1\n");
  expect(print).toHaveBeenCalledWith(
    { name: "reference", retained: ["pvc-1"] },
    false,
  );
});

test("app down prints nothing in plain mode when it retained nothing", async () => {
  vi.mocked(appDown).mockResolvedValue({ retained: [], warnings: [] } as never);
  const context = appContext("down");
  await appCommand(context);
  await actionsOf().down!(context, runner);
  expect(print).not.toHaveBeenCalled();
});

test("app down in --json mode prints the report, and omits the warnings key when there are none", async () => {
  vi.mocked(appDown).mockResolvedValue({ retained: [], warnings: [] } as never);
  const context = appContext("down", true);
  await appCommand(context);
  await actionsOf().down!(context, runner);
  expect(print).toHaveBeenCalledWith({ name: "reference", retained: [] }, true);
});

