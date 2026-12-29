import { describe, expect, test } from "vitest";
import { LocalLoginProof } from "./openbao-local-login-proof.js";
import {
  cluster,
  depsFor,
  ran,
  text,
  token,
} from "./openbao-local-login-proof.fixtures.js";
import { WayBack } from "./openbao-local-login-way-back.js";

describe("WayBack", () => {
  test("prints each failed action in the order it failed", async () => {
    const lines: string[] = [];
    const way = new WayBack((line) => lines.push(line));

    await way.attempt("first", () => Promise.reject(new Error("one")));
    await way.attempt("second", () => Promise.reject(new Error("two")));

    expect(lines).toEqual([
      "step 8 way-back: first failed, one",
      "step 8 way-back: second failed, two",
    ]);
  });

  test("throws every failed action in one error", async () => {
    const way = new WayBack(() => undefined);

    await way.attempt("first", () => Promise.reject(new Error("one")));
    await way.attempt("second", () => Promise.reject(new Error("two")));

    expect(() => way.finish(true)).toThrow(
      "The way back failed: first failed, one; second failed, two",
    );
  });

  test("prints no removed line and throws nothing when it removed nothing", () => {
    const lines: string[] = [];
    const way = new WayBack((line) => lines.push(line));

    way.finish(true);

    expect(lines).toEqual([]);
  });

  test("names the actions it removed in one line, when the proof started", async () => {
    const lines: string[] = [];
    const way = new WayBack((line) => lines.push(line));

    await way.undo("release openbao", () => Promise.resolve());
    way.finish(true);

    expect(lines).toEqual(["step 8 way-back: removed release openbao"]);
  });
});

describe("LocalLoginProof: the volumes of the claims, by name", () => {
  test("lists the volumes of the claims before it removes the release", async () => {
    const { runner, calls } = cluster({ claimedVolumes: ["pvc-a"] });
    const { deps } = depsFor(runner, { ending: "remove" });

    await new LocalLoginProof(deps).run();

    const listAt = calls.findIndex((call) =>
      text(call).includes("get persistentvolumeclaim --namespace openbao"),
    );
    const releaseAt = calls.findIndex((call) =>
      text(call).includes("helm uninstall"),
    );
    expect(listAt).toBeGreaterThanOrEqual(0);
    expect(listAt).toBeLessThan(releaseAt);
  });

  test("deletes the volumes by name after the namespace ends", async () => {
    const { runner, calls } = cluster({ claimedVolumes: ["pvc-a", "pvc-b"] });
    const { deps } = depsFor(runner, { ending: "remove" });

    await new LocalLoginProof(deps).run();

    const namespaceAt = calls.findIndex((call) =>
      text(call).includes("delete namespace openbao"),
    );
    const volumesAt = calls.findIndex((call) =>
      text(call).includes("delete persistentvolume pvc-a pvc-b"),
    );
    expect(namespaceAt).toBeGreaterThanOrEqual(0);
    expect(volumesAt).toBeGreaterThan(namespaceAt);
  });

  test("deletes exactly the named volumes, never by a label, a class or a claim namespace", async () => {
    const { runner, calls } = cluster({ claimedVolumes: ["pvc-a"] });
    const { deps } = depsFor(runner, { ending: "remove" });

    await new LocalLoginProof(deps).run();

    const deletes = calls.filter((call) =>
      text(call).includes("delete persistentvolume"),
    );
    expect(deletes.map((call) => call.args)).toEqual([
      [
        "--context",
        "k3d-kore-local",
        "delete",
        "persistentvolume",
        "pvc-a",
        "--ignore-not-found",
      ],
    ]);
  });
});

describe("LocalLoginProof: the volumes of the claims, in its lines", () => {
  test("prints one line that names the volumes it removed and says their data stays on the node", async () => {
    const { runner } = cluster({ claimedVolumes: ["pvc-a", "pvc-b"] });
    const { deps, lines } = depsFor(runner, { ending: "remove" });

    await new LocalLoginProof(deps).run();

    expect(lines).toContain(
      "step 8 way-back: removed volumes pvc-a, pvc-b; their data directories stay on the node",
    );
  });

  test("deletes no volume and prints no volume line when no claim is bound", async () => {
    const { runner, calls } = cluster();
    const { deps, lines } = depsFor(runner, { ending: "remove" });

    await new LocalLoginProof(deps).run();

    expect(ran(calls, "delete persistentvolume")).toBe(false);
    expect(lines.some((line) => line.includes("volumes"))).toBe(false);
  });

  test("keeps the volumes when the namespace does not end, and names them to find by hand", async () => {
    const { runner, calls } = cluster({
      claimedVolumes: ["pvc-a"],
      failingCommands: [
        {
          part: "delete namespace openbao",
          stderr: "namespace is stuck in Terminating",
        },
      ],
    });
    const { deps, lines } = depsFor(runner, { ending: "remove" });

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /namespace is stuck in Terminating/,
    );
    expect(ran(calls, "delete persistentvolume")).toBe(false);
    expect(lines.join("\n")).toMatch(
      /the volumes pvc-a were not deleted, because the namespace openbao did not end.*get persistentvolume/,
    );
  });

  test("reports a failed list of the volumes, names the command to find them by hand, and still removes the release and the namespace", async () => {
    const { runner, calls } = cluster({
      failingCommands: [
        { part: "get persistentvolumeclaim", stderr: "forbidden" },
      ],
    });
    const { deps, lines } = depsFor(runner, { ending: "remove" });

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(/forbidden/);
    expect(ran(calls, "helm uninstall")).toBe(true);
    expect(ran(calls, "delete namespace openbao")).toBe(true);
    expect(ran(calls, "delete persistentvolume")).toBe(false);
    expect(lines.join("\n")).toContain(
      "Find the volumes by hand with kubectl --context k3d-kore-local get persistentvolume",
    );
  });
});

describe("LocalLoginProof: the way back reports every failure", () => {
  test("reports each failed way-back action, with the error text of its command", async () => {
    const { runner } = cluster({
      failingCommands: [
        { part: "helm uninstall", stderr: "release is busy" },
        { part: "delete namespace openbao", stderr: "namespace is stuck" },
      ],
    });
    const { deps, lines } = depsFor(runner, { ending: "remove" });

    await expect(new LocalLoginProof(deps).run()).rejects.toThrow(
      /release is busy.*namespace is stuck/s,
    );
    expect(lines).toContain(
      "step 8 way-back: release openbao failed, helm uninstall failed with exit code 1: release is busy",
    );
    expect(lines).toContain(
      "step 8 way-back: namespace openbao failed, kubectl delete namespace failed with exit code 1: namespace is stuck",
    );
  });

  test("keeps a token out of every failed way-back message", async () => {
    const denied = `denied with ${token}`;
    const { runner } = cluster({
      failingCommands: [
        { part: "helm uninstall", stderr: denied },
        { part: "delete namespace openbao", stderr: denied },
      ],
    });
    const { deps, lines } = depsFor(runner, { ending: "remove" });

    await expect(new LocalLoginProof(deps).run()).rejects.not.toThrow(token);
    expect(lines.join("\n")).not.toContain(token);
  });
});
