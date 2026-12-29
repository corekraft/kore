import { describe, expect, test } from "vitest";
import {
  clusterDouble,
  commandsOf,
  namespace,
  root,
  run,
  runId,
  runWithoutRunId,
} from "./secrets-api-proof-run-cluster.js";
import { openBaoImage, proofNodeContainer } from "./secrets-api-proof.js";

const ownNodeImage = `docker.io/kore-proof/secrets-api:${runId}`;
const runFolder = `${root}/.kore/report/secrets-api-proof-${runId}`;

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
  });

  test("refuses to start while a namespace of that name exists, removes nothing and changes nothing", async () => {
    const double = clusterDouble({
      namespaceExists: true,
      namespaceLabelled: true,
    });
    await expect(run(double)).rejects.toThrow(/ask the lead/i);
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

  test("installs the chart with the made-up chart value on, in the local environment", async () => {
    const double = clusterDouble();
    await run(double);
    const values = [...double.written.entries()].find(([path]) =>
      path.endsWith("values.json"),
    );
    expect(JSON.parse(values?.[1] ?? "{}")).toMatchObject({
      madeUpValues: "on",
      environment: "local",
    });
  });

  test("reports the chart value line and the two reader lines, with no made-up value in them", async () => {
    const double = clusterDouble();
    const lines: string[] = [];
    await run(double, (line) => lines.push(line));
    expect(lines.some((line) => line.includes("not an activation"))).toBe(true);
    expect(lines.filter((line) => line.includes("equal: yes"))).toHaveLength(2);
    expect(lines.join("\n")).not.toMatch(/made-up-(value|second)-[0-9a-f]{16}/);
  });

  test("reports every check and ok when each answer is right", async () => {
    const double = clusterDouble();
    const result = await run(double);
    expect(result.ok).toBe(true);
    expect(result.checks).toHaveLength(18);
  });
});

describe("the node images that the proof checks after the import", () => {
  test("reads the node images after the k3d image import and before it makes any object", async () => {
    const double = clusterDouble();
    await run(double);
    const commands = commandsOf(double);
    const importIndex = commands.findIndex((line) =>
      line.startsWith("k3d image import "),
    );
    const readIndex = commands.indexOf(
      `docker exec ${proofNodeContainer} ctr -n k8s.io images ls -q`,
    );
    const createIndex = commands.findIndex((line) =>
      line.includes("kubectl --context k3d-kore-local create "),
    );
    expect(importIndex).toBeGreaterThanOrEqual(0);
    expect(readIndex).toBeGreaterThan(importIndex);
    expect(createIndex).toBeGreaterThan(readIndex);
  });

  test("stops before it makes any object when the node lacks its own image, names the image and the node, and removes its test images and run folder", async () => {
    const double = clusterDouble({ nodeImagesAfterImport: [openBaoImage] });
    const error = await messageOf(run(double));
    expect(error).toContain(ownNodeImage);
    expect(error).toContain(proofNodeContainer);
    expect(error).toContain("made no object in the cluster");
    expect(error).toContain("new start is possible");
    expect(
      double.calls.filter(
        (call) => call.command === "kubectl" && call.args.includes("create"),
      ),
    ).toEqual([]);
    expect(commandsOf(double)).toContain(
      `docker image rm kore-proof/secrets-api:${runId}`,
    );
    expect(commandsOf(double)).toContain(
      `docker exec ${proofNodeContainer} ctr --namespace k8s.io images rm ${ownNodeImage}`,
    );
    expect(double.removedDirs).toContain(runFolder);
    expect(double.namespaceExists()).toBe(false);
  });

  test("stops before it makes any object when the node lacks the OpenBao image, and names the image and the node", async () => {
    const double = clusterDouble({ nodeImagesAfterImport: [ownNodeImage] });
    const error = await messageOf(run(double));
    expect(error).toContain(openBaoImage);
    expect(error).toContain(proofNodeContainer);
    expect(error).toContain("made no object in the cluster");
    expect(
      double.calls.filter(
        (call) => call.command === "kubectl" && call.args.includes("create"),
      ),
    ).toEqual([]);
  });
});

describe("the report of a failed wait for a deployment", () => {
  test("writes the describe of the deployment, the describe of its pods and the namespace events before cleanup", async () => {
    const double = clusterDouble({ waitFails: "openbao" });
    const error = await messageOf(run(double));
    expect(error).toContain("wait for deployment/openbao");
    const commands = commandsOf(double);
    expect(commands).toContain(
      `kubectl --context k3d-kore-local -n ${namespace} describe deployment openbao`,
    );
    expect(commands).toContain(
      `kubectl --context k3d-kore-local -n ${namespace} describe pods -l app.kubernetes.io/name=openbao`,
    );
    expect(commands).toContain(
      `kubectl --context k3d-kore-local -n ${namespace} get events`,
    );
    const report = double.reports.join("\n");
    expect(report).toContain("deployment openbao is described");
    expect(report).toContain("pods of deployment openbao are described");
    expect(report).toContain(`events of namespace ${namespace} are listed`);
    const diagnosisIndex = double.reports.findIndex((line) =>
      line.includes("deployment openbao is described"),
    );
    const cleanupIndex = double.reports.findIndex((line) =>
      line.startsWith("removed host image"),
    );
    expect(diagnosisIndex).toBeLessThan(cleanupIndex);
  });

  test("still cleans up after a failed wait for a deployment", async () => {
    const double = clusterDouble({ waitFails: "openbao" });
    await expect(run(double)).rejects.toThrow(/wait for deployment\/openbao/);
    const commands = commandsOf(double);
    expect(
      commands.some((line) => line.includes("delete deployment openbao")),
    ).toBe(true);
    expect(commands).toContain(
      `docker image rm kore-proof/secrets-api:${runId}`,
    );
    expect(double.removedDirs).toContain(runFolder);
  });

  test("writes the same report before cleanup when the helm wait for the secrets API deployment fails", async () => {
    const double = clusterDouble({ waitFails: "secrets-api" });
    const error = await messageOf(run(double));
    expect(error).toContain("install the secrets API chart");
    const commands = commandsOf(double);
    expect(commands).toContain(
      `kubectl --context k3d-kore-local -n ${namespace} describe deployment secrets-api`,
    );
    expect(commands).toContain(
      `kubectl --context k3d-kore-local -n ${namespace} describe pods -l app.kubernetes.io/name=secrets-api`,
    );
    expect(commands).toContain(
      `kubectl --context k3d-kore-local -n ${namespace} get events`,
    );
    expect(
      commands.some((line) => line.includes("delete deployment secrets-api")),
    ).toBe(true);
  });
});

describe("the proof namespace of a run", () => {
  test("uses the short commit of the repository in its namespace when no run id is given", async () => {
    const double = clusterDouble();
    await runWithoutRunId(double);
    const git = double.calls.find((call) => call.command === "git");
    expect(git?.args).toEqual(["rev-parse", "--short=12", "HEAD"]);
    expect(git?.cwd).toBe(root);
    expect(
      double.calls.some(
        (call) =>
          call.command === "kubectl" &&
          call.args.includes("create") &&
          call.input?.includes(`"name":"${namespace}"`),
      ),
    ).toBe(true);
  });

  test("runs in its own namespace while the old fixed namespace still stands, and touches nothing there", async () => {
    const double = clusterDouble({ oldNamespaceExists: true });
    const result = await run(double);
    expect(result.ok).toBe(true);
    expect(double.namespaceExists()).toBe(true);
    const commands = commandsOf(double);
    expect(
      commands.some(
        (line) =>
          line.includes(`-n ${namespace}`) ||
          line.includes(`namespace ${namespace}`),
      ),
    ).toBe(true);
    expect(
      commands.filter(
        (line) =>
          line.includes("secrets-api-proof") &&
          !line.includes(namespace) &&
          (line.includes("delete") || line.includes("create")),
      ),
    ).toEqual([]);
    expect(commands.filter((line) => line.includes("/v1/sys/audit/"))).toEqual(
      [],
    );
  });
});

describe("the report of a failed wait keeps the wait error and holds no secret", () => {
  test("keeps the error of the wait when a describe read fails, and still runs the cleanup", async () => {
    const double = clusterDouble({
      waitFails: "proof-client",
      diagnosisReadFails: true,
    });
    const error = await messageOf(run(double));
    expect(error).toContain("wait for deployment/proof-client");
    expect(double.reports.join("\n")).toContain("pod describe failed");
    expect(
      commandsOf(double).some((line) =>
        line.includes("delete deployment proof-client"),
      ),
    ).toBe(true);
    expect(double.removedDirs).toContain(runFolder);
  });

  test("writes no secret value and no token to the report", async () => {
    const double = clusterDouble({
      waitFails: "openbao",
      leakSecretsInDiagnosis: true,
    });
    await expect(run(double)).rejects.toThrow(/wait for deployment\/openbao/);
    const report = double.reports.join("\n");
    expect(double.rootToken()).not.toBe("");
    expect(report).toContain("[redacted]");
    expect(report).not.toContain(double.rootToken());
    expect(report).not.toMatch(/eyJ/);
  });
});
