import { describe, expect, test } from "vitest";
import { LocalLoginProof } from "./openbao-local-login-proof.js";
import {
  cluster,
  depsFor,
  isSealRemove,
  ran,
  text,
  type Call,
} from "./openbao-local-login-proof.fixtures.js";

function expectNothingRemoved(calls: Call[]): void {
  expect(ran(calls, "helm uninstall")).toBe(false);
  expect(ran(calls, "delete namespace")).toBe(false);
  expect(ran(calls, "delete persistentvolume")).toBe(false);
  expect(calls.some(isSealRemove)).toBe(false);
}

const recoveryFails = {
  part: "sys/rotate/recovery/init",
  stderr: "recovery refused",
};

describe("LocalLoginProof: the keeping ending is the default", () => {
  test("keeps the release, the namespace, the volumes and the seal key after a complete run", async () => {
    const { runner, calls } = cluster({ claimedVolumes: ["pvc-a"] });
    const { deps } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expectNothingRemoved(calls);
  });

  test("removes only the state directory", async () => {
    const { runner } = cluster({ claimedVolumes: ["pvc-a"] });
    const { deps } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(deps.remove).toHaveBeenCalledTimes(1);
    expect(deps.remove).toHaveBeenCalledWith("/work/proof");
  });
});

describe("LocalLoginProof: the keeping ending after a stop or a plan", () => {
  test("keeps every object after a failed install", async () => {
    const { runner, calls } = cluster({
      helmFails: true,
      claimedVolumes: ["pvc-a"],
    });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /helm upgrade failed/,
    );

    expectNothingRemoved(calls);
  });

  test("keeps every object after a step that fails after the login", async () => {
    const { runner, calls } = cluster({
      failingCommands: [recoveryFails],
      claimedVolumes: ["pvc-a"],
    });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /recovery refused/,
    );

    expectNothingRemoved(calls);
  });

  test("keeps every object after a run without --apply", async () => {
    const { runner, calls } = cluster({ claimedVolumes: ["pvc-a"] });
    const { deps } = depsFor(runner, { apply: false });

    const outcome = await new LocalLoginProof(deps).run();

    expect(outcome).toBe("planned");
    expectNothingRemoved(calls);
  });
});

describe("LocalLoginProof: what stays is named", () => {
  test("names the release and the namespace that stay", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(lines).toContain(
      "step 8 way-back: release openbao stays in namespace openbao of k3d-kore-local",
    );
    expect(lines).toContain(
      "step 8 way-back: namespace openbao stays in k3d-kore-local",
    );
  });

  test("names each volume of a claim that stays", async () => {
    const { runner } = cluster({ claimedVolumes: ["pvc-a", "pvc-b"] });
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(lines).toContain(
      "step 8 way-back: volume pvc-a stays; its claim is in namespace openbao",
    );
    expect(lines).toContain(
      "step 8 way-back: volume pvc-b stays; its claim is in namespace openbao",
    );
  });

  test("names the seal key with its node, and says it stays", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(lines).toContain(
      "step 8 way-back: seal key /run/kore/openbao/static-seal.key on k3d-kore-local-server-0 stays",
    );
  });
});

describe("LocalLoginProof: the service account and the login mount", () => {
  test("removes the service account when the run stops before step 6, and prints its name", async () => {
    const { runner, calls } = cluster({ failingCommands: [recoveryFails] });
    const { deps, lines } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /recovery refused/,
    );

    expect(ran(calls, "delete serviceaccount openbao-bootstrap")).toBe(true);
    expect(lines).toContain(
      "step 8 way-back: removed service account openbao-bootstrap, state directory",
    );
  });

  test("prints that the login mount stays when the run stops before step 6, and does not disable it", async () => {
    const { runner, calls } = cluster({ failingCommands: [recoveryFails] });
    const { deps, lines } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /recovery refused/,
    );

    expect(ran(calls, "auth disable bootstrap")).toBe(false);
    expect(lines).toContain(
      "step 8 way-back: login mount bootstrap stays on the server, with its role bootstrap",
    );
  });

  test("removes the service account only once, in step 6, when the run completes", async () => {
    const { runner, calls } = cluster();
    const { deps, lines } = depsFor(runner);

    await new LocalLoginProof(deps).run();

    expect(
      calls.filter((call) => text(call).includes("delete serviceaccount")),
    ).toHaveLength(1);
    expect(
      lines.some((line) => line.includes("login mount bootstrap stays")),
    ).toBe(false);
  });

  test("removes no service account when the run stops before the login", async () => {
    const { runner, calls } = cluster({ helmFails: true });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /helm upgrade failed/,
    );

    expect(ran(calls, "delete serviceaccount")).toBe(false);
  });
});

describe("LocalLoginProof: no message tells the reader to remove", () => {
  test("tells no reader to remove a namespace, a release or a volume, even after failed steps", async () => {
    const { runner } = cluster({
      claimedVolumes: ["pvc-a"],
      failingCommands: [
        recoveryFails,
        { part: "get persistentvolumeclaim", stderr: "forbidden" },
      ],
    });
    const { deps, lines } = depsFor(runner);

    const failure = await new LocalLoginProof(deps).run().then(
      () => "",
      (error: Error) => error.message,
    );
    const printed = [...lines, failure].join("\n");

    expect(printed).not.toMatch(
      /\b(delete|remove|uninstall)\b.*\b(namespace|release|volume|persistentvolume)\b/i,
    );
  });

  test("names the command to find the volumes, and gives no delete command, when the list fails", async () => {
    const { runner } = cluster({
      failingCommands: [
        { part: "get persistentvolumeclaim", stderr: "forbidden" },
      ],
    });
    const { deps, lines } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(/forbidden/);

    expect(lines.join("\n")).toContain(
      "Find the volumes by hand with kubectl --context k3d-kore-local get persistentvolume.",
    );
    expect(lines.join("\n")).not.toContain("delete persistentvolume");
  });
});

describe("LocalLoginProof: the refusal of an existing namespace", () => {
  test("says that this run changes nothing in the cluster, and tells the reader to ask the lead", async () => {
    const { runner } = cluster({ namespaceExists: true });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      "The namespace openbao already exists in k3d-kore-local. This run changes nothing in the cluster. Ask the lead how to proceed.",
    );
  });

  test("tells no reader to delete the namespace", async () => {
    const { runner } = cluster({ namespaceExists: true });
    const { deps } = depsFor(runner);

    await expect(new LocalLoginProof(deps).run()).rejects.not.toThrow(/delete/);
  });
});

describe("LocalLoginProof: a run without --apply says no rerun is possible", () => {
  test("prints the stack summary without a rerun, and says that nothing is applied", async () => {
    const { runner } = cluster();
    const { deps, lines } = depsFor(runner, { apply: false });

    await new LocalLoginProof(deps).run();

    expect(lines).toContain(
      "step 4 apply-vault-stack: planned 1 changes; nothing is applied",
    );
    expect(lines.join("\n")).not.toMatch(/rerun|run again/);
  });
});
