import { expect, test } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { recoverRelease } from "./release-recovery.js";
import { fakeRepository } from "./platform-support.js";

type Revision = { revision: number; status: string; description?: string };

function helm(history: Revision[] | undefined, stuckAfterUninstall = false) {
  const calls: string[][] = [];
  let state = history;
  const runner: Runner = {
    async run(command, args) {
      calls.push([command, ...args]);
      if (args[0] === "history") {
        if (!state) {
          throw new CommandError(command, args, {
            stdout: "",
            stderr: "Error: release: not found",
            code: 1,
          });
        }
        return { stdout: JSON.stringify(state), stderr: "", code: 0 };
      }
      if (args[0] === "uninstall" && !stuckAfterUninstall) {
        state = undefined;
      }
      if (args[0] === "rollback" && state) {
        state = [...state, { revision: state.length + 1, status: "deployed" }];
      }
      return { stdout: "", stderr: "", code: 0 };
    },
  };
  return { runner, calls };
}
const target = { name: "reference", namespace: "reference", timeout: "10m" };
const verbs = (calls: string[][]) => calls.map((call) => call[1]);
const repository = fakeRepository();

test("a release that never deployed is uninstalled and its absence verified", async () => {
  const { runner, calls } = helm([{ revision: 1, status: "failed" }]);
  await expect(recoverRelease(repository, runner, target)).resolves.toBe(
    "uninstalled",
  );
  expect(verbs(calls)).toEqual(["history", "uninstall", "history"]);
});

test("recovery fails naming the release when the uninstall left it behind", async () => {
  const { runner } = helm([{ revision: 1, status: "failed" }], true);
  await expect(recoverRelease(repository, runner, target)).rejects.toThrow(
    /release reference in namespace reference is still present after uninstall/,
  );
});

test.each(["pending-upgrade", "pending-rollback"])(
  "a canceled %s returns to the last deployed revision instead of uninstalling",
  async (status) => {
    const { runner, calls } = helm([
      { revision: 1, status: "superseded" },
      { revision: 2, status: "deployed" },
      { revision: 3, status },
    ]);
    await expect(recoverRelease(repository, runner, target)).resolves.toBe(
      "rolled-back",
    );
    expect(verbs(calls)).toEqual(["history", "rollback", "history"]);
    expect(calls[1]).toEqual(
      expect.arrayContaining(["reference", "2", "--wait"]),
    );
    expect(calls.some((call) => call[1] === "uninstall")).toBe(false);
  },
);

const canceledUpgrade: Revision[] = [
  { revision: 1, status: "superseded" },
  { revision: 2, status: "deployed" },
  { revision: 3, status: "pending-upgrade" },
];
const argocdOwned = { ...target, owner: "argocd" as const };
const argocdDelivery = { "platform-argocd-delivery": true };
const argocdRefused = fakeRepository({
  features: {
    ...argocdDelivery,
    "release-recovery-argocd-refusal": true,
  },
});
const argocdFlagOff = fakeRepository({ features: argocdDelivery });

test("with release-recovery-argocd-refusal on and kore-config-delivery installed, a canceled upgrade of a release Argo CD owns is refused, naming its git revert, and no helm rollback runs", async () => {
  const { runner, calls } = helm(canceledUpgrade);
  await expect(
    recoverRelease(argocdRefused, runner, argocdOwned, undefined, true),
  ).rejects.toThrow(
    /release reference in namespace reference is owned by Argo CD.*git revert of its record in infra\/catalog\/components\.yaml.*platform-argocd-delivery/s,
  );
  expect(verbs(calls)).toEqual(["history"]);
  expect(calls.some((call) => call[1] === "rollback")).toBe(false);
});

test("with release-recovery-argocd-refusal on but kore-config-delivery not installed, a canceled upgrade of a release Argo CD owns is rolled back by helm, since helm still owns it in that window (ADR 0153)", async () => {
  const { runner, calls } = helm(canceledUpgrade);
  await expect(
    recoverRelease(argocdRefused, runner, argocdOwned, undefined, false),
  ).resolves.toBe("rolled-back");
  expect(verbs(calls)).toEqual(["history", "rollback", "history"]);
  expect(calls[1]).toEqual(
    expect.arrayContaining(["reference", "2", "--wait"]),
  );
});

test("with release-recovery-argocd-refusal off, a canceled upgrade of a release Argo CD owns is rolled back by helm even once kore-config-delivery is installed", async () => {
  const { runner, calls } = helm(canceledUpgrade);
  await expect(
    recoverRelease(argocdFlagOff, runner, argocdOwned, undefined, true),
  ).resolves.toBe("rolled-back");
  expect(verbs(calls)).toEqual(["history", "rollback", "history"]);
});

test("with release-recovery-argocd-refusal off, a canceled upgrade of a release Argo CD owns is rolled back by helm as before, even while platform-argocd-delivery is on", async () => {
  const { runner, calls } = helm(canceledUpgrade);
  await expect(
    recoverRelease(argocdFlagOff, runner, argocdOwned),
  ).resolves.toBe("rolled-back");
  expect(verbs(calls)).toEqual(["history", "rollback", "history"]);
  expect(calls[1]).toEqual(
    expect.arrayContaining(["reference", "2", "--wait"]),
  );
});

test("with release-recovery-argocd-refusal on but platform-argocd-delivery off, an argocd-named release is rolled back by kore, since kore owns it then", async () => {
  const { runner, calls } = helm(canceledUpgrade);
  const flagOnDeliveryOff = fakeRepository({
    features: { "release-recovery-argocd-refusal": true },
  });
  await expect(
    recoverRelease(flagOnDeliveryOff, runner, argocdOwned),
  ).resolves.toBe("rolled-back");
  expect(verbs(calls)).toEqual(["history", "rollback", "history"]);
});

test("with release-recovery-argocd-refusal on, a release kore owns is rolled back as before", async () => {
  const { runner, calls } = helm(canceledUpgrade);
  await expect(
    recoverRelease(argocdRefused, runner, { ...target, owner: "kore" }),
  ).resolves.toBe("rolled-back");
  expect(verbs(calls)).toEqual(["history", "rollback", "history"]);
});

test("with release-recovery-argocd-refusal on, a release Argo CD owns that never deployed is still uninstalled, since only a rollback is refused", async () => {
  const { runner, calls } = helm([{ revision: 1, status: "failed" }]);
  await expect(
    recoverRelease(argocdRefused, runner, argocdOwned),
  ).resolves.toBe("uninstalled");
  expect(verbs(calls)).toEqual(["history", "uninstall", "history"]);
});

test("a deployed release, even after a failed upgrade, is left to helm", async () => {
  const { runner, calls } = helm([
    { revision: 1, status: "deployed" },
    { revision: 2, status: "failed" },
  ]);
  await expect(recoverRelease(repository, runner, target)).resolves.toBe(
    "none",
  );
  expect(verbs(calls)).toEqual(["history"]);
});

test("a missing release needs nothing", async () => {
  const { runner } = helm(undefined);
  await expect(recoverRelease(repository, runner, target)).resolves.toBe(
    "none",
  );
});

test("the guard runs before anything is uninstalled and can refuse", async () => {
  const { runner, calls } = helm([{ revision: 1, status: "failed" }]);
  await expect(
    recoverRelease(repository, runner, target, async () => {
      throw new Error("retained data exists");
    }),
  ).rejects.toThrow(/retained data exists/);
  expect(calls.some((call) => call[1] === "uninstall")).toBe(false);
});

test("a history failure other than a missing release is rethrown, never read as no release", async () => {
  const runner: Runner = {
    async run(command, args) {
      throw new CommandError(command, args, {
        stdout: "",
        stderr: "connection refused",
        code: 1,
      });
    },
  };
  await expect(recoverRelease(repository, runner, target)).rejects.toThrow(
    "connection refused",
  );
});

test("a canceled upgrade with no earlier live revision is left to helm", async () => {
  const { runner, calls } = helm([
    { revision: 1, status: "failed" },
    { revision: 2, status: "pending-upgrade" },
  ]);
  await expect(recoverRelease(repository, runner, target)).resolves.toBe(
    "none",
  );
  expect(verbs(calls)).toEqual(["history"]);
});

test("a rollback that does not leave the release deployed fails naming the revision it rolled back to", async () => {
  const history: Revision[] = [
    { revision: 1, status: "superseded" },
    { revision: 2, status: "deployed" },
    { revision: 3, status: "pending-upgrade" },
  ];
  const runner: Runner = {
    async run(_command, args) {
      const stdout = args[0] === "history" ? JSON.stringify(history) : "";
      return { stdout, stderr: "", code: 0 };
    },
  };
  await expect(recoverRelease(repository, runner, target)).rejects.toThrow(
    /not deployed after rolling back to revision 2/,
  );
});

const substrateTarget = {
  name: "kore-agent-substrate",
  namespace: "agent-substrate",
  timeout: "10m",
};
const kindLocal = fakeRepository({
  name: "local",
  provider: "k3d",
  kubeContext: "k3d-kore-local",
  k3d: { clusterName: "kore-local" },
});
const deployedClosed = "kore desired-state sha256:closed";
const openedValues = "kore substrate values sha256:opened";
const killedClose = "kore substrate values sha256:closed-values";

test("on kore-local a close killed after the opened revision rolls back to the last revision with no opened values, never to the opened one", async () => {
  const { runner, calls } = helm([
    { revision: 1, status: "superseded", description: deployedClosed },
    { revision: 2, status: "deployed", description: openedValues },
    { revision: 3, status: "pending-upgrade", description: killedClose },
  ]);
  await expect(
    recoverRelease(kindLocal, runner, substrateTarget),
  ).resolves.toBe("rolled-back");
  expect(calls[1]).toEqual(
    expect.arrayContaining(["kore-agent-substrate", "1", "--wait"]),
  );
  expect(calls[1]).not.toContain("2");
});

test("on kore-local a killed close with no earlier revision free of opened values is refused, names the pending record to delete and the rerun, and never names a rollback", async () => {
  const { runner, calls } = helm([
    { revision: 1, status: "deployed", description: openedValues },
    { revision: 2, status: "pending-upgrade", description: killedClose },
  ]);
  const failure = await recoverRelease(kindLocal, runner, substrateTarget).then(
    () => undefined,
    (error: Error) => error,
  );
  expect(failure?.message).toMatch(
    /release kore-agent-substrate in namespace agent-substrate holds no revision without opened Agent Substrate values.*kubectl --context k3d-kore-local delete secret sh\.helm\.release\.v1\.kore-agent-substrate\.v2 --namespace agent-substrate.*kore platform up --environment local again/s,
  );
  expect(failure?.message).not.toContain("rollback");
  expect(calls.some((call) => call[1] === "rollback")).toBe(false);
});

test("on kore-nonprod the same killed close still rolls back to the last deployed revision, as before", async () => {
  const { runner, calls } = helm([
    { revision: 1, status: "superseded", description: deployedClosed },
    { revision: 2, status: "deployed", description: openedValues },
    { revision: 3, status: "pending-upgrade", description: killedClose },
  ]);
  await expect(
    recoverRelease(
      fakeRepository({ name: "nonprod" }),
      runner,
      substrateTarget,
    ),
  ).resolves.toBe("rolled-back");
  expect(calls[1]).toEqual(
    expect.arrayContaining(["kore-agent-substrate", "2", "--wait"]),
  );
});
