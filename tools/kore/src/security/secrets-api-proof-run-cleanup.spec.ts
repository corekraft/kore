import { describe, expect, test } from "vitest";
import {
  clusterDouble,
  commandsOf,
  runId,
  run,
} from "./secrets-api-proof-run-cluster.js";

const bindingName = `secrets-api-proof-${runId}-openbao-review`;
const image = `kore-proof/secrets-api:${runId}`;

describe("the cleanup of the secrets API proof keeps the namespace", () => {
  test("keeps the namespace and prints its name, removes its workloads and binding by name, and reads that no pod runs, after a failed check", async () => {
    const double = clusterDouble({ leakValue: true });
    const result = await run(double);
    expect(result.ok).toBe(false);
    const commands = commandsOf(double);
    for (const name of ["openbao", "proof-client", "secrets-api"]) {
      expect(commands).toContain(
        `kubectl --context k3d-kore-local -n secrets-api-proof delete deployment ${name} --ignore-not-found --wait=true --timeout=300s --cascade=foreground`,
      );
    }
    expect(commands).toContain(
      "kubectl --context k3d-kore-local -n secrets-api-proof get pods -o name",
    );
    expect(commands.filter((line) => /delete namespace/i.test(line))).toEqual(
      [],
    );
    expect(double.namespaceExists()).toBe(true);
    expect(double.reports).toContain("kept namespace secrets-api-proof");
    expect(double.reports).toContain(
      `removed cluster role binding ${bindingName}`,
    );
    expect(double.reports).toContain(`removed host image ${image}`);
    expect(double.reports).toContain(`removed node image ${image}`);
    expect(double.reports).toContain(
      `removed run folder /work/kore/.kore/report/secrets-api-proof-${runId}`,
    );
    expect(double.deleted.has(bindingName)).toBe(true);
    expect(commands).toContain(
      `kubectl --context k3d-kore-local get clusterrolebinding ${bindingName} -o name`,
    );
  });

  test("fails when a pod still runs in the kept namespace, and asks the lead, after removing its workloads", async () => {
    const double = clusterDouble({ podSurvives: true });
    const error = await run(double).then(
      () => "",
      (failure: unknown) =>
        failure instanceof Error ? failure.message : String(failure),
    );
    expect(error).toMatch(/A pod still runs/);
    expect(error).toMatch(/ask the lead/i);
    expect(double.namespaceExists()).toBe(true);
    expect(
      commandsOf(double).filter((line) => /delete namespace/i.test(line)),
    ).toEqual([]);
  });
});

describe("the cleanup of the secrets API proof removes its workloads and other resources", () => {
  test("stops a pod that goes only when its deployment delete is foreground", async () => {
    const double = clusterDouble({ podStopsOnForeground: true });
    const result = await run(double);
    expect(result.ok).toBe(true);
    const commands = commandsOf(double);
    for (const name of ["openbao", "proof-client", "secrets-api"]) {
      expect(commands).toContain(
        `kubectl --context k3d-kore-local -n secrets-api-proof delete deployment ${name} --ignore-not-found --wait=true --timeout=300s --cascade=foreground`,
      );
    }
    expect(double.reports).toContain(
      "checked that no pod runs in namespace secrets-api-proof",
    );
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
});

describe("the cleanup of the secrets API proof stops on failure and keeps the namespace", () => {
  test("stops at a failed build and deletes nothing it did not make", async () => {
    const double = clusterDouble({ buildFails: true });
    await expect(run(double)).rejects.toThrow(/docker build/);
    expect(
      commandsOf(double).filter((line) => line.includes("delete")),
    ).toEqual([]);
  });

  test("keeps the namespace after the audit file cannot be read, and names the file", async () => {
    const double = clusterDouble({ auditMissing: true });
    await expect(run(double)).rejects.toThrow(/audit file/);
    expect(double.namespaceExists()).toBe(true);
    expect(
      commandsOf(double).filter((line) => /delete namespace/i.test(line)),
    ).toEqual([]);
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
