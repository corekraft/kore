import { describe, expect, test } from "vitest";
import {
  namespaceStays,
  proofNamespace,
  proofNodeContainer,
} from "./secrets-api-proof.js";
import { clusterDouble } from "./secrets-api-proof-run-double-fixtures.js";
import { runSecretsApiProof } from "./secrets-api-proof-run.live.js";

const root = "/work/kore";
const runId = "0123456789ab";
const image = `kore-proof/secrets-api:${runId}`;
const ownNodeImage = `docker.io/${image}`;
const runFolder = `${root}/.kore/report/secrets-api-proof-${runId}`;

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
    const double = clusterDouble({ nodeImagesAfterImport: [] });
    const error = await messageOf(run(double));
    expect(error).toContain(ownNodeImage);
    expect(error).toContain(proofNodeContainer);
    expect(error).toContain("made no object in the cluster");
    expect(error).toContain("new start is possible");
    expect(error).toMatch(/run the proof again/i);
    expect(
      double.calls.filter(
        (call) => call.command === "kubectl" && call.args.includes("create"),
      ),
    ).toEqual([]);
    expect(commandsOf(double)).toContain(`docker image rm ${image}`);
    expect(commandsOf(double)).toContain(
      `docker exec ${proofNodeContainer} ctr --namespace k8s.io images rm ${ownNodeImage}`,
    );
    expect(double.removedDirs).toContain(runFolder);
    expect(double.namespaceExists()).toBe(false);
  });

  test("passes when the node has only the built image and no OpenBao image", async () => {
    const double = clusterDouble({ nodeImagesAfterImport: [ownNodeImage] });
    const result = await run(double);
    expect(result.ok).toBe(true);
  });
});

describe("the report of a failed wait for a deployment", () => {
  test("writes the describe of the deployment, the describe of its pods and the namespace events before cleanup", async () => {
    const double = clusterDouble({ waitFails: "openbao" });
    const error = await messageOf(run(double));
    expect(error).toContain("wait for deployment/openbao");
    expect(error).toContain(namespaceStays(proofNamespace));
    expect(error).not.toMatch(/run the proof again/i);
    const commands = commandsOf(double);
    expect(commands).toContain(
      "kubectl --context k3d-kore-local -n secrets-api-proof describe deployment openbao",
    );
    expect(commands).toContain(
      "kubectl --context k3d-kore-local -n secrets-api-proof describe pods -l app.kubernetes.io/name=openbao",
    );
    expect(commands).toContain(
      "kubectl --context k3d-kore-local -n secrets-api-proof get events",
    );
    const report = double.reports.join("\n");
    expect(report).toContain("deployment openbao is described");
    expect(report).toContain("pods of deployment openbao are described");
    expect(report).toContain(
      "events of namespace secrets-api-proof are listed",
    );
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
    expect(commands).toContain(`docker image rm ${image}`);
    expect(double.removedDirs).toContain(runFolder);
  });

  test("writes the same report before cleanup when the helm wait for the secrets API deployment fails", async () => {
    const double = clusterDouble({ waitFails: "secrets-api" });
    const error = await messageOf(run(double));
    expect(error).toContain("install the secrets API chart");
    expect(error).toContain(namespaceStays(proofNamespace));
    expect(error).not.toMatch(/run the proof again/i);
    const commands = commandsOf(double);
    expect(commands).toContain(
      "kubectl --context k3d-kore-local -n secrets-api-proof describe deployment secrets-api",
    );
    expect(commands).toContain(
      "kubectl --context k3d-kore-local -n secrets-api-proof describe pods -l app.kubernetes.io/name=secrets-api",
    );
    expect(commands).toContain(
      "kubectl --context k3d-kore-local -n secrets-api-proof get events",
    );
    expect(
      commands.some((line) => line.includes("delete deployment secrets-api")),
    ).toBe(true);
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
    expect(error).toContain(namespaceStays(proofNamespace));
    expect(error).not.toMatch(/run the proof again/i);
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
