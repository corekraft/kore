import { describe, expect, test } from "vitest";
import {
  clusterDouble,
  commandsOf,
  runId,
  run,
} from "./secrets-api-proof-run-cluster.js";

const bindingName = `secrets-api-proof-${runId}-openbao-review`;
const image = `kore-proof/secrets-api:${runId}`;

describe("the cleanup of the secrets API proof", () => {
  test("removes the namespace and the binding by name, and reads the binding back gone, after a failed check", async () => {
    const double = clusterDouble({ leakValue: true });
    const result = await run(double);
    expect(result.ok).toBe(false);
    const commands = commandsOf(double);
    expect(commands).toContain(
      "kubectl --context k3d-kore-local delete namespace secrets-api-proof --ignore-not-found --wait=true --timeout=300s",
    );
    expect(double.deleted.has(bindingName)).toBe(true);
    expect(commands).toContain(
      `kubectl --context k3d-kore-local get clusterrolebinding ${bindingName} -o name`,
    );
    expect(double.namespaceExists()).toBe(false);
  });

  test("names the command that deletes a cluster role binding still there after its delete, and asks for a second run", async () => {
    const double = clusterDouble({ bindingSurvivesDelete: true });
    await expect(run(double)).rejects.toThrow(
      `clusterrolebinding ${bindingName} still exists after its delete. Delete it by hand with kubectl --context k3d-kore-local delete clusterrolebinding ${bindingName}, then run the proof again.`,
    );
  });

  test("removes the image from the host and from the cluster node", async () => {
    const double = clusterDouble();
    await run(double);
    const commands = commandsOf(double);
    expect(commands).toContain(`docker image rm ${image}`);
    expect(commands).toContain(
      `docker exec k3d-kore-local-server-0 ctr --namespace k8s.io images rm docker.io/${image}`,
    );
  });

  test("stops at a failed build and deletes nothing it did not make", async () => {
    const double = clusterDouble({ buildFails: true });
    await expect(run(double)).rejects.toThrow(/docker build/);
    expect(
      commandsOf(double).filter((line) => line.includes("delete")),
    ).toEqual([]);
  });

  test("removes the namespace after the audit file cannot be read, and names the file", async () => {
    const double = clusterDouble({ auditMissing: true });
    await expect(run(double)).rejects.toThrow(/audit file/);
    expect(double.namespaceExists()).toBe(false);
  });

  test("writes a results file with no made-up value in it", async () => {
    const double = clusterDouble({ leakValue: true });
    await run(double);
    const results = [...double.written.entries()].find(
      ([path]) => path.endsWith(".json") && !path.endsWith("values.json"),
    );
    expect(results?.[1]).toContain('"ok": false');
    expect(results?.[1]).not.toContain(double.seeded());
  });
});
