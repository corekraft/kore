import { expect, test, vi } from "vitest";
import { platformRecoveryHoldFlag } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { refuseRecover, refuseWhileHoldLive } from "./recovery-hold-refusal.js";

const vps = { name: "vps", provider: "managed", kubeContext: "vps-context" };
const flagOn = { features: { [platformRecoveryHoldFlag]: true } };
const flagOff = { features: { [platformRecoveryHoldFlag]: false } };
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
const heldProject = JSON.stringify({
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

function rejectingRunner(stderr: string): Runner {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    throw new CommandError(command, args, { stdout: "", stderr, code: 1 });
  });
  return { run };
}

test("the platform recovery hold flag is named for the hold", () => {
  expect(platformRecoveryHoldFlag).toBe("platform-recovery-hold");
});

test("--recover is refused while platform-recovery-hold is off, and the message names that flag and the plain up", () => {
  expect(() => refuseRecover(fakeRepository({ ...vps, ...flagOff }))).toThrow(
    "--recover needs platform-recovery-hold on in vps, and it is off there. Run kore platform up --environment vps without --recover to install the platform with no hold.",
  );
});

test("--recover is refused while platform-recovery-hold is on, because no command applies the hold yet", () => {
  expect(() => refuseRecover(fakeRepository({ ...vps, ...flagOn }))).toThrow(
    "--recover is refused in vps: no command applies the recovery hold yet, so platform-recovery-hold on changes nothing. Run kore platform up --environment vps without --recover to install the platform with no hold.",
  );
});

test("a plain up with platform-recovery-hold off reads nothing from the cluster, so it runs as before", async () => {
  const { runner, run } = fakeRunner(() => heldProject);
  await refuseWhileHoldLive(fakeRepository({ ...vps, ...flagOff }), runner);
  expect(run).not.toHaveBeenCalled();
});

test("a plain up with platform-recovery-hold on reads the configuration AppProject in the environment's configured context", async () => {
  const { runner, run } = fakeRunner(() => "{}");
  await refuseWhileHoldLive(fakeRepository({ ...vps, ...flagOn }), runner);
  expect(run).toHaveBeenCalledWith("kubectl", readArgs, { capture: true });
});

test("a plain up proceeds when the configuration AppProject has no deny window", async () => {
  const { runner } = fakeRunner(() => '{"spec":{"syncWindows":[]}}');
  await expect(
    refuseWhileHoldLive(fakeRepository({ ...vps, ...flagOn }), runner),
  ).resolves.toBeUndefined();
});

test("a plain up refuses while a live hold denies every sync, and the message names --recover", async () => {
  const { runner } = fakeRunner(() => heldProject);
  await expect(
    refuseWhileHoldLive(fakeRepository({ ...vps, ...flagOn }), runner),
  ).rejects.toThrow(
    "The recovery hold is live in vps: Argo CD denies every sync in the platform-configuration AppProject. A plain kore platform up would lift it, so it is refused. Keep the hold with kore platform up --environment vps --recover; that command is refused until the hold is built.",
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
    await expect(
      refuseWhileHoldLive(
        fakeRepository({ ...vps, ...flagOn }),
        rejectingRunner(stderr),
      ),
    ).resolves.toBeUndefined();
  },
);

test("a plain up rethrows a read failure that is not a missing AppProject, so an unreadable hold is never taken for none", async () => {
  const failure = new CommandError("kubectl", readArgs, {
    stdout: "",
    stderr: "Unable to connect to the server: dial tcp: i/o timeout",
    code: 1,
  });
  const run = vi.fn(async () => {
    throw failure;
  });
  await expect(
    refuseWhileHoldLive(fakeRepository({ ...vps, ...flagOn }), { run }),
  ).rejects.toBe(failure);
});

test("a plain up names the read when the AppProject output is not JSON, so the hold is not read as none", async () => {
  const { runner } = fakeRunner(() => "not json");
  await expect(
    refuseWhileHoldLive(fakeRepository({ ...vps, ...flagOn }), runner),
  ).rejects.toThrow(
    "kubectl --context vps-context -n argocd get appproject platform-configuration returned output that is not JSON, so the recovery hold cannot be read; run kubectl --context vps-context -n argocd get appproject platform-configuration --output yaml",
  );
});
