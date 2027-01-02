import { describe, expect, test } from "vitest";
import { namespaceStays, proofNamespace } from "./secrets-api-proof.js";
import { clusterDouble } from "./secrets-api-proof-run-double-fixtures.js";
import { runSecretsApiProof } from "./secrets-api-proof-run.live.js";

const root = "/work/kore";
const runId = "0123456789ab";
const bindingName = `secrets-api-proof-${runId}-openbao-review`;
const image = `kore-proof/secrets-api:${runId}`;

function run(double: ReturnType<typeof clusterDouble>) {
  return runSecretsApiProof({
    runner: double.runner,
    root,
    files: double.files,
    report: (line) => double.reports.push(line),
    runId,
  });
}

function commandsOf(double: ReturnType<typeof clusterDouble>): string[] {
  return double.calls.map((call) => [call.command, ...call.args].join(" "));
}

function messageOf(outcome: Promise<unknown>): Promise<string> {
  return outcome.then(
    () => "",
    (failure: unknown) =>
      failure instanceof Error ? failure.message : String(failure),
  );
}

describe("the secrets API proof on kore-local", () => {
  test("refuses to start while a namespace of that name without the label of the proof exists, and deletes nothing", async () => {
    const double = clusterDouble({ namespaceExists: true });
    await expect(run(double)).rejects.toThrow(/already exists/);
    expect(
      commandsOf(double).filter((line) => line.includes("delete")),
    ).toEqual([]);
    expect(double.removedDirs).toEqual([]);
    expect(double.written.size).toBe(0);
  });

  test("refuses to start while a namespace of that name exists, removes nothing and changes nothing", async () => {
    const double = clusterDouble({
      namespaceExists: true,
      namespaceLabelled: true,
    });
    const message = await messageOf(run(double));
    expect(message).toMatch(/ask your lead/i);
    expect(message).toContain(namespaceStays(proofNamespace));
    expect(message).not.toMatch(/run the proof again/i);
    expect(
      commandsOf(double).filter((line) => line.includes("delete")),
    ).toEqual([]);
    expect(double.removedDirs).toEqual([]);
    expect(double.written.size).toBe(0);
    expect(double.namespaceExists()).toBe(true);
  });

  test("builds the server image from the repository root with its Dockerfile", async () => {
    const double = clusterDouble();
    await run(double);
    const build = double.calls.find(
      (call) => call.command === "docker" && call.args[0] === "build",
    );
    expect(build?.cwd).toBe(root);
    expect(build?.args).toContain("apps/secrets-api/Dockerfile");
  });

  test("installs the chart from its folder with the flag on as a value of this run", async () => {
    const double = clusterDouble();
    await run(double);
    const helm = double.calls.find((call) => call.command === "helm");
    expect(helm?.args).toContain(`${root}/apps/secrets-api/charts/workload`);
    const values = [...double.written.entries()].find(([path]) =>
      path.endsWith("values.json"),
    );
    expect(JSON.parse(values?.[1] ?? "{}")).toMatchObject({ flag: "on" });
  });

  test("reports every check and ok when each answer is right", async () => {
    const double = clusterDouble();
    const result = await run(double);
    expect(result.ok).toBe(true);
    expect(result.checks).toHaveLength(9);
  });
});

describe("the cleanup of the secrets API proof", () => {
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
    expect(double.deleted.has(bindingName)).toBe(true);
    expect(commands).toContain(
      `kubectl --context k3d-kore-local get clusterrolebinding ${bindingName} -o name`,
    );
  });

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

  test("fails when a pod still runs in the kept namespace, and asks the lead, after removing its workloads", async () => {
    const double = clusterDouble({ podSurvives: true });
    const error = await messageOf(run(double));
    expect(error).toMatch(/A pod still runs/);
    expect(error).toMatch(/ask your lead/i);
    expect(error).toContain(namespaceStays(proofNamespace));
    expect(error).not.toMatch(/run the proof again/i);
    expect(double.namespaceExists()).toBe(true);
    expect(
      commandsOf(double).filter((line) => /delete namespace/i.test(line)),
    ).toEqual([]);
  });
});

describe("the cleanup of the secrets API proof removes its resources", () => {
  test("names the command that deletes a cluster role binding still there after its delete, and says the namespace stays", async () => {
    const double = clusterDouble({ bindingSurvivesDelete: true });
    const message = await messageOf(run(double));
    expect(message).toContain(
      `clusterrolebinding ${bindingName} still exists after its delete. Delete it by hand with kubectl --context k3d-kore-local delete clusterrolebinding ${bindingName}. ${namespaceStays(proofNamespace)}`,
    );
    expect(message).not.toMatch(/run the proof again/i);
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
    const message = await messageOf(run(double));
    expect(message).toMatch(/docker build/);
    expect(message).toMatch(/run the proof again/i);
    expect(
      commandsOf(double).filter((line) => line.includes("delete")),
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
