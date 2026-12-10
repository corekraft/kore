import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, platformRecoveryHoldFlag } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { refuseRecover, refuseWhileHoldLive } from "./recovery-hold-refusal.js";

vi.mock("../config/index.js");

const vps = fakeRepository({
  name: "vps",
  provider: "managed",
  kubeContext: "vps-context",
});
const readArgs = [
  "--context",
  "vps-context",
  "-n",
  "argocd",
  "get",
  "appproject",
  "platform-configuration",
  "--output",
  "json",
];
const denyAll = JSON.stringify({
  spec: {
    syncWindows: [
      {
        kind: "deny",
        schedule: "* * * * *",
        duration: "24h",
        applications: ["*"],
      },
    ],
  },
});

function flagIs(on: boolean): void {
  vi.mocked(featureEnabled).mockReturnValue(on);
}

function rejectingRunner(stderr: string): Runner {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    throw new CommandError(command, args, { stdout: "", stderr, code: 1 });
  });
  return { run };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
});

test("the platform recovery hold flag is named for the hold", () => {
  expect(platformRecoveryHoldFlag).toBe("platform-recovery-hold");
});

test("--recover is refused while platform-recovery-hold is off, and the message names that flag and the plain up", () => {
  flagIs(false);
  expect(() => refuseRecover(vps)).toThrow(
    "--recover needs platform-recovery-hold on in vps, and it is off there. Run kore platform up --environment vps without --recover to install the platform with no hold.",
  );
  expect(featureEnabled).toHaveBeenCalledWith(
    vps.environment,
    platformRecoveryHoldFlag,
  );
});

test("--recover is refused while platform-recovery-hold is on, because no command applies the hold yet", () => {
  flagIs(true);
  expect(() => refuseRecover(vps)).toThrow(
    "--recover is refused in vps: no command applies the recovery hold yet, so platform-recovery-hold on changes nothing. Run kore platform up --environment vps without --recover to install the platform with no hold.",
  );
});

test("a plain up with platform-recovery-hold off reads nothing from the cluster, so it runs as before", async () => {
  flagIs(false);
  const { runner, run } = fakeRunner(() => denyAll);
  await refuseWhileHoldLive(vps, runner);
  expect(run).not.toHaveBeenCalled();
});

test("a plain up with platform-recovery-hold on reads the configuration AppProject in the environment's configured context", async () => {
  flagIs(true);
  const { runner, run } = fakeRunner(() => "{}");
  await refuseWhileHoldLive(vps, runner);
  expect(run).toHaveBeenCalledWith("kubectl", readArgs, { capture: true });
});

test("a plain up proceeds when the configuration AppProject has no deny window", async () => {
  flagIs(true);
  const { runner } = fakeRunner(() => '{"spec":{"syncWindows":[]}}');
  await expect(refuseWhileHoldLive(vps, runner)).resolves.toBeUndefined();
});

test("a plain up refuses while a deny-all sync window is live, and the message names the window, its cause and --recover", async () => {
  flagIs(true);
  const { runner } = fakeRunner(() => denyAll);
  await expect(refuseWhileHoldLive(vps, runner)).rejects.toThrow(
    "A deny-all sync window is live on the platform-configuration AppProject in vps, so a plain kore platform up is refused: it would re-render that AppProject without the window. No command clears the window yet. kore platform up --environment vps --recover is the command that creates such a window, and it is refused until the recovery hold is built.",
  );
});

test.each([
  [
    "the AppProject is not created yet",
    'Error from server (NotFound): appprojects.argoproj.io "platform-configuration" not found',
  ],
  [
    "the AppProject resource type is not installed yet",
    'error: the server doesn\'t have a resource type "appproject"',
  ],
])(
  "a plain up on a fresh profile proceeds, since %s, so no hold is live",
  async (_case, stderr) => {
    flagIs(true);
    await expect(
      refuseWhileHoldLive(vps, rejectingRunner(stderr)),
    ).resolves.toBeUndefined();
  },
);

test("a plain up rethrows a not-found error that is not about the AppProject, so a missing credential plugin is never taken for no hold", async () => {
  flagIs(true);
  const failure = new CommandError("kubectl", readArgs, {
    stdout: "",
    stderr: "exec: executable kubelogin not found",
    code: 1,
  });
  await expect(
    refuseWhileHoldLive(vps, rejectingRunner(failure.result.stderr)),
  ).rejects.toThrow("exec: executable kubelogin not found");
});

test("a plain up rethrows a read failure that is not a missing AppProject, so an unreadable hold is never taken for none", async () => {
  flagIs(true);
  const failure = new CommandError("kubectl", readArgs, {
    stdout: "",
    stderr: "Unable to connect to the server: dial tcp: i/o timeout",
    code: 1,
  });
  const run = vi.fn(async () => {
    throw failure;
  });
  await expect(refuseWhileHoldLive(vps, { run })).rejects.toBe(failure);
});

test("a plain up names the read when the AppProject output is not JSON, so the hold is not read as none", async () => {
  flagIs(true);
  const { runner } = fakeRunner(() => "not json");
  await expect(refuseWhileHoldLive(vps, runner)).rejects.toThrow(
    "kubectl --context vps-context -n argocd get appproject platform-configuration returned output that is not JSON, so the recovery hold cannot be read; run kubectl --context vps-context -n argocd get appproject platform-configuration --output yaml",
  );
});
