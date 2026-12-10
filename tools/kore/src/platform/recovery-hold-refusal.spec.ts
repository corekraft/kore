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
  spec: { syncWindows: [{ kind: "deny", applications: ["*"] }] },
});

function flagIs(on: boolean): void {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => on && flag === platformRecoveryHoldFlag,
  );
}

function failing(stderr: string): Runner {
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

test("refuseRecover refuses --recover and the message names the cause and the plain up to run instead", () => {
  expect(() => refuseRecover(vps)).toThrow(
    "--recover is refused in vps: no command applies the recovery hold yet, so --recover stays refused whatever platform-recovery-hold is. Run kore platform up --environment vps without --recover to install the platform with no hold.",
  );
});

test("a plain up with platform-recovery-hold off reads nothing from the cluster", async () => {
  flagIs(false);
  const { runner, run } = fakeRunner(() => denyAll);
  await refuseWhileHoldLive(vps, runner);
  expect(run).not.toHaveBeenCalled();
});

test("a plain up reads the configuration AppProject in the environment's context and proceeds when no deny-all window is set", async () => {
  flagIs(true);
  const { runner, run } = fakeRunner(() => '{"spec":{"syncWindows":[]}}');
  await expect(refuseWhileHoldLive(vps, runner)).resolves.toBeUndefined();
  expect(run).toHaveBeenCalledWith("kubectl", readArgs, { capture: true });
});

test("a plain up refuses while a deny-all sync window is live, naming the window, its possible sources, the manual clearing command and --recover", async () => {
  flagIs(true);
  await expect(
    refuseWhileHoldLive(vps, fakeRunner(() => denyAll).runner),
  ).rejects.toThrow(
    'A deny-all sync window is live on the platform-configuration AppProject in vps, so a plain kore platform up is refused: it would re-render that AppProject without the window. The window comes from a recovery hold or from the maintenance hold in the chart values, and no command clears it yet. Clear it by hand only once the restore it guards is confirmed: kubectl --context vps-context -n argocd patch appproject platform-configuration --type json -p \'[{"op":"remove","path":"/spec/syncWindows"}]\'. kore platform up --environment vps --recover is the command that creates such a window, and it is refused until the recovery hold is built.',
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
  "a plain up on a fresh profile proceeds, since %s",
  async (_case, stderr) => {
    flagIs(true);
    await expect(
      refuseWhileHoldLive(vps, failing(stderr)),
    ).resolves.toBeUndefined();
  },
);

test.each([
  "exec: executable kubelogin not found",
  "Unable to connect to the server: dial tcp: i/o timeout",
])(
  "a plain up rethrows the read failure %s, so an unreadable hold is never taken for none",
  async (stderr) => {
    flagIs(true);
    await expect(refuseWhileHoldLive(vps, failing(stderr))).rejects.toThrow(
      stderr,
    );
  },
);

test("a plain up names the read when the AppProject output is not JSON, so the hold is not read as none", async () => {
  flagIs(true);
  await expect(
    refuseWhileHoldLive(vps, fakeRunner(() => "not json").runner),
  ).rejects.toThrow(
    "kubectl --context vps-context -n argocd get appproject platform-configuration returned output that is not JSON, so the recovery hold cannot be read; run kubectl --context vps-context -n argocd get appproject platform-configuration --output yaml",
  );
});
