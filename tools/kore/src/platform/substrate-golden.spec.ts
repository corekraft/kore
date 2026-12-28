import { describe, expect, test, vi } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import {
  goldenBuildNeeded,
  goldenNeedsBuild,
  kubectlGoldenJobs,
  parseGoldenMarker,
  recordGolden,
  verifyGolden,
  type GoldenJobs,
  type GoldenMarker,
  type GoldenMarkerPorts,
} from "./substrate-golden.js";

const template = "sandbox-0123456789ab";
const context = "k3d-kore-local";
const namespace = "ate-system";

function markerPorts(read: GoldenMarkerPorts["readMarker"]): GoldenMarkerPorts {
  return { readMarker: vi.fn(read) };
}

function jobs(overrides: Partial<GoldenJobs> = {}): GoldenJobs {
  return {
    ledgerUris: vi.fn(async () => []),
    runCronJob: vi.fn(async () => ["result equal"]),
    writeMarker: vi.fn(async () => undefined),
    ...overrides,
  };
}

interface Answer {
  stdout?: string;
  stderr?: string;
  code?: number;
}

function answering(answers: Record<string, Answer>): Runner & {
  calls: string[];
} {
  const calls: string[] = [];
  return {
    calls,
    run: vi.fn(async (command: string, args: readonly string[]) => {
      const key = [command, ...args].join(" ");
      calls.push(key);
      const answer = answers[key];
      if (answer === undefined) {
        throw new Error(`no answer for ${key}`);
      }
      const result: RunResult = {
        stdout: answer.stdout ?? "",
        stderr: answer.stderr ?? "",
        code: answer.code ?? 0,
      };
      if (result.code !== 0) {
        throw new CommandError(command, args, result);
      }
      return result;
    }),
  };
}

describe("goldenBuildNeeded", () => {
  test("needs a golden build when no marker exists", () => {
    expect(goldenBuildNeeded(undefined, template)).toBe(true);
  });

  test("needs a golden build when the marker names another template", () => {
    const other: GoldenMarker = { templateName: "sandbox-fedcba987654" };
    expect(goldenBuildNeeded(other, template)).toBe(true);
  });

  test("needs no golden build when the marker names this template", () => {
    const same: GoldenMarker = { templateName: template };
    expect(goldenBuildNeeded(same, template)).toBe(false);
  });
});

describe("goldenNeedsBuild reads the marker before it decides", () => {
  test("a failed read of the marker ends the start red, and no decision is made", async () => {
    const ports = markerPorts(async () => {
      throw new Error("connection refused");
    });

    await expect(goldenNeedsBuild(ports, template)).rejects.toThrow(
      "connection refused",
    );
    expect(ports.readMarker).toHaveBeenCalledTimes(1);
  });

  test("an absent marker counts as needed", async () => {
    const ports = markerPorts(async () => undefined);

    await expect(goldenNeedsBuild(ports, template)).resolves.toBe(true);
  });
});

describe("parseGoldenMarker", () => {
  test("reads the template name from the marker ConfigMap", () => {
    const text = JSON.stringify({
      data: { templateName: template },
    });

    expect(parseGoldenMarker(text)).toEqual({ templateName: template });
  });

  test("refuses a marker with no template name, and names the ConfigMap", () => {
    expect(() => parseGoldenMarker(JSON.stringify({ data: {} }))).toThrow(
      /kore-local-golden-build.*templateName/s,
    );
  });

  test("refuses a template name that is not sandbox and twelve hex characters", () => {
    const text = JSON.stringify({ data: { templateName: "sandbox-xyz" } });

    expect(() => parseGoldenMarker(text)).toThrow(
      /sandbox-xyz.*sandbox-<12 hexadecimal characters>/s,
    );
  });

  test("refuses text that is not JSON, and names the ConfigMap", () => {
    expect(() => parseGoldenMarker("not json")).toThrow(
      /kore-local-golden-build.*not JSON/s,
    );
  });
});

describe("recordGolden", () => {
  test("fails when the ledger holds no snapshot the record did not hold before", async () => {
    const golden = jobs({
      ledgerUris: vi.fn(async () => ["s3://b/atespaces/a/tags/old"]),
    });

    await expect(recordGolden(golden)).rejects.toThrow(/did not hold before/);
    expect(golden.runCronJob).toHaveBeenCalledWith("golden-digest-record");
  });

  test("passes when the ledger gains a snapshot the record did not hold before", async () => {
    const golden = jobs({
      ledgerUris: vi
        .fn()
        .mockResolvedValueOnce(["s3://b/atespaces/a/tags/old"])
        .mockResolvedValueOnce([
          "s3://b/atespaces/a/tags/old",
          "s3://b/atespaces/a/tags/new",
        ]),
    });

    await expect(recordGolden(golden)).resolves.toBeUndefined();
  });
});

describe("verifyGolden", () => {
  test("writes the marker only after verify ends with result equal", async () => {
    const golden = jobs({
      runCronJob: vi.fn(async () => ["s3://b/x/y/z ok", "result equal"]),
    });

    await verifyGolden(golden, template);

    expect(golden.writeMarker).toHaveBeenCalledWith(template);
  });

  test("writes no marker and names the last line when verify does not end with result equal", async () => {
    const golden = jobs({
      runCronJob: vi.fn(async () => [
        "tag/object different",
        "result different",
      ]),
    });

    await expect(verifyGolden(golden, template)).rejects.toThrow(
      /result different/,
    );
    expect(golden.writeMarker).not.toHaveBeenCalled();
  });
});

describe("kubectlGoldenJobs", () => {
  test("reads the snapshot URIs of the ledger from its digests key", async () => {
    const digests = JSON.stringify({
      version: 1,
      snapshots: [{ snapshotUri: "s3://b/atespaces/a/tags/t1" }],
    });
    const runner = answering({
      [`kubectl --context ${context} get configmap golden-snapshot-digests -n ${namespace} -o json`]:
        { stdout: JSON.stringify({ data: { "digests.json": digests } }) },
    });

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespace,
    );

    await expect(golden.ledgerUris()).resolves.toEqual([
      "s3://b/atespaces/a/tags/t1",
    ]);
  });

  test("refuses a ledger key that is not JSON, and names the key", async () => {
    const runner = answering({
      [`kubectl --context ${context} get configmap golden-snapshot-digests -n ${namespace} -o json`]:
        { stdout: JSON.stringify({ data: { "digests.json": "{" } }) },
    });

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespace,
    );

    await expect(golden.ledgerUris()).rejects.toThrow(/digests\.json.*JSON/s);
  });

  test("runs a Job from the CronJob, waits for it, and returns its log lines", async () => {
    const jobName = "golden-digest-record-1";
    const runner = answering({
      [`kubectl --context ${context} create job ${jobName} --from=cronjob/golden-digest-record -n ${namespace}`]:
        { stdout: `job.batch/${jobName} created` },
      [`kubectl --context ${context} wait --for=condition=complete job/${jobName} -n ${namespace} --timeout=900s`]:
        { stdout: `job.batch/${jobName} condition met` },
      [`kubectl --context ${context} logs job/${jobName} -n ${namespace}`]: {
        stdout: "tag/object equal\nresult equal\n",
      },
    });

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespace,
      () => 1,
    );

    await expect(golden.runCronJob("golden-digest-record")).resolves.toEqual([
      "tag/object equal",
      "result equal",
    ]);
  });

  test("writes the marker by replacing the ConfigMap kore-local-golden-build", async () => {
    const runner = answering({
      [`kubectl --context ${context} delete configmap kore-local-golden-build -n ${namespace} --ignore-not-found`]:
        { stdout: "" },
      [`kubectl --context ${context} create configmap kore-local-golden-build -n ${namespace} --from-literal=templateName=${template}`]:
        { stdout: `configmap/kore-local-golden-build created` },
    });

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespace,
      () => 1,
    );

    await golden.writeMarker(template);

    expect(runner.calls).toHaveLength(2);
  });
});
