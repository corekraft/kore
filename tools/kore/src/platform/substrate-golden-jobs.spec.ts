import { describe, expect, test, vi } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { kubectlGoldenMarker } from "./substrate-golden.js";
import { kubectlGoldenJobs } from "./substrate-golden-jobs.js";

const template = "sandbox-0123456789ab";
const context = "k3d-kore-local";
const markerNamespace = "ate-system";
const namespaces = { cron: "cron-ns", ledger: "setup-ns" };
const markerCommand = `kubectl --context ${context} get configmap kore-local-golden-build -n ${markerNamespace} -o json`;

interface Answer {
  stdout?: string;
  stderr?: string;
  code?: number;
}

function toResult(command: string, args: readonly string[], answer: Answer) {
  const result: RunResult = {
    stdout: answer.stdout ?? "",
    stderr: answer.stderr ?? "",
    code: answer.code ?? 0,
  };
  if (result.code !== 0) {
    throw new CommandError(command, args, result);
  }
  return result;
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
      return toResult(command, args, answer);
    }),
  };
}

function answeringInOrder(answers: Record<string, Answer[]>): Runner & {
  calls: string[];
} {
  const calls: string[] = [];
  return {
    calls,
    run: vi.fn(async (command: string, args: readonly string[]) => {
      const key = [command, ...args].join(" ");
      calls.push(key);
      const queue = answers[key];
      const answer = queue && queue.length > 1 ? queue.shift() : queue?.[0];
      if (answer === undefined) {
        throw new Error(`no answer for ${key}`);
      }
      return toResult(command, args, answer);
    }),
  };
}

function clock(start = 0) {
  let current = start;
  return {
    now: () => current,
    sleep: vi.fn(async (milliseconds: number) => {
      current += milliseconds;
    }),
  };
}

const jobPath = (job: string) => `get job ${job} -n cron-ns -o json`;

describe("kubectlGoldenMarker", () => {
  test("is undefined when the marker ConfigMap does not exist yet", async () => {
    const runner = answering({
      [markerCommand]: {
        stderr:
          'Error from server (NotFound): configmaps "kore-local-golden-build" not found',
        code: 1,
      },
    });

    await expect(
      kubectlGoldenMarker({ runner, kubeContext: context }),
    ).resolves.toBeUndefined();
  });

  test("refuses a marker that is not JSON, and gives the delete command with its context and the rerun", async () => {
    const runner = answering({
      [markerCommand]: { stdout: "not json" },
    });

    await expect(
      kubectlGoldenMarker({ runner, kubeContext: context }),
    ).rejects.toThrow(
      /not JSON.*kubectl --context k3d-kore-local delete configmap kore-local-golden-build --namespace ate-system.*kore platform up --environment local again/s,
    );
  });

  test("reads the template name from the marker ConfigMap", async () => {
    const runner = answering({
      [markerCommand]: {
        stdout: JSON.stringify({ data: { templateName: template } }),
      },
    });

    await expect(
      kubectlGoldenMarker({ runner, kubeContext: context }),
    ).resolves.toEqual({ templateName: template });
  });
});

describe("kubectlGoldenJobs ledger", () => {
  test("reads the snapshot URIs of the ledger from the ledger namespace, by its digests key", async () => {
    const digests = JSON.stringify({
      version: 1,
      snapshots: [{ snapshotUri: "s3://b/atespaces/a/tags/t1" }],
    });
    const runner = answering({
      [`kubectl --context ${context} get configmap golden-snapshot-digests -n setup-ns -o json`]:
        { stdout: JSON.stringify({ data: { "digests.json": digests } }) },
    });

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespaces,
      clock(),
    );

    await expect(golden.ledgerUris()).resolves.toEqual([
      "s3://b/atespaces/a/tags/t1",
    ]);
  });

  test("refuses a ledger key that is not JSON, and names the key and the ledger namespace", async () => {
    const runner = answering({
      [`kubectl --context ${context} get configmap golden-snapshot-digests -n setup-ns -o json`]:
        { stdout: JSON.stringify({ data: { "digests.json": "{" } }) },
    });

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespaces,
      clock(),
    );

    await expect(golden.ledgerUris()).rejects.toThrow(
      /digests\.json.*setup-ns.*JSON/s,
    );
  });
});

describe("kubectlGoldenJobs runs a Job", () => {
  test("waits until the Job completes, then returns its succeeded result and log lines", async () => {
    const runner = answeringInOrder({
      [`kubectl --context ${context} create job golden-digest-record-0 --from=cronjob/golden-digest-record -n cron-ns`]:
        [{ stdout: "job.batch/golden-digest-record-0 created" }],
      [`kubectl --context ${context} ${jobPath("golden-digest-record-0")}`]: [
        { stdout: JSON.stringify({ status: {} }) },
        { stdout: JSON.stringify({ status: { succeeded: 1 } }) },
      ],
      [`kubectl --context ${context} logs job/golden-digest-record-0 -n cron-ns`]:
        [{ stdout: "tag/object equal\nresult equal\n" }],
    });
    const time = clock();

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespaces,
      time,
    );

    await expect(golden.runCronJob("golden-digest-record")).resolves.toEqual({
      succeeded: true,
      lines: ["tag/object equal", "result equal"],
      logs: "kubectl --context k3d-kore-local logs job/golden-digest-record-0 --namespace cron-ns",
    });
    expect(time.sleep).toHaveBeenCalledTimes(1);
  });

  test("a Job that failed returns its log lines at once, without waiting for a timeout", async () => {
    const runner = answeringInOrder({
      [`kubectl --context ${context} create job golden-digest-verify-0 --from=cronjob/golden-digest-verify -n cron-ns`]:
        [{ stdout: "job.batch/golden-digest-verify-0 created" }],
      [`kubectl --context ${context} ${jobPath("golden-digest-verify-0")}`]: [
        { stdout: JSON.stringify({ status: { failed: 1 } }) },
      ],
      [`kubectl --context ${context} logs job/golden-digest-verify-0 -n cron-ns`]:
        [{ stdout: "tag/object different\nresult different\n" }],
    });
    const time = clock();

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespaces,
      time,
    );

    await expect(golden.runCronJob("golden-digest-verify")).resolves.toEqual({
      succeeded: false,
      lines: ["tag/object different", "result different"],
      logs: "kubectl --context k3d-kore-local logs job/golden-digest-verify-0 --namespace cron-ns",
    });
    expect(time.sleep).not.toHaveBeenCalled();
  });

  test("a Job that neither completes nor fails within the wait ends red, and names the Job", async () => {
    const runner = answering({
      [`kubectl --context ${context} create job golden-digest-record-0 --from=cronjob/golden-digest-record -n cron-ns`]:
        { stdout: "created" },
      [`kubectl --context ${context} ${jobPath("golden-digest-record-0")}`]: {
        stdout: JSON.stringify({ status: { active: 1 } }),
      },
    });
    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespaces,
      clock(),
    );

    await expect(golden.runCronJob("golden-digest-record")).rejects.toThrow(
      /golden-digest-record-0.*cron-ns.*neither completed nor failed.*kubectl --context k3d-kore-local logs job\/golden-digest-record-0 --namespace cron-ns, then run kore platform up --environment local again/s,
    );
  });
});

describe("kubectlGoldenJobs refuses a malformed run", () => {
  test("refuses a run whose before list is not JSON, and gives the delete command with its context and the rerun", async () => {
    const runner = answering({
      [`kubectl --context ${context} get configmap kore-local-golden-run -n ate-system -o json`]:
        {
          stdout: JSON.stringify({
            data: { templateName: template, before: "not json" },
          }),
        },
    });
    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespaces,
      clock(),
    );

    await expect(golden.readRun()).rejects.toThrow(
      /before list that is not JSON.*kubectl --context k3d-kore-local delete configmap kore-local-golden-run --namespace ate-system.*kore platform up --environment local again/s,
    );
  });

  test("refuses a run whose before list is not a list of URIs, and gives the delete command with its context and the rerun", async () => {
    const runner = answering({
      [`kubectl --context ${context} get configmap kore-local-golden-run -n ate-system -o json`]:
        {
          stdout: JSON.stringify({
            data: { templateName: template, before: '"s3://b/one"' },
          }),
        },
    });
    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespaces,
      clock(),
    );

    await expect(golden.readRun()).rejects.toThrow(
      /no before list of snapshot URIs.*kubectl --context k3d-kore-local delete configmap kore-local-golden-run --namespace ate-system.*kore platform up --environment local again/s,
    );
  });
});

describe("kubectlGoldenJobs writes the run and the marker", () => {
  test("reads the run, and the run is undefined when its ConfigMap does not exist", async () => {
    const runner = answering({
      [`kubectl --context ${context} get configmap kore-local-golden-run -n ate-system -o json`]:
        {
          stderr:
            'Error from server (NotFound): configmaps "kore-local-golden-run" not found',
          code: 1,
        },
    });

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespaces,
      clock(),
    );

    await expect(golden.readRun()).resolves.toBeUndefined();
  });

  test("writes the run with its template name and its first read", async () => {
    const runner = answering({
      [`kubectl --context ${context} delete configmap kore-local-golden-run -n ate-system --ignore-not-found`]:
        { stdout: "" },
      [`kubectl --context ${context} create configmap kore-local-golden-run -n ate-system --from-literal=templateName=${template} --from-literal=before=["s3://b/atespaces/a/tags/old"]`]:
        { stdout: "configmap/kore-local-golden-run created" },
    });

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespaces,
      clock(),
    );

    await golden.writeRun({
      templateName: template,
      before: ["s3://b/atespaces/a/tags/old"],
    });

    expect(runner.calls).toHaveLength(2);
  });

  test("writes the marker by replacing the ConfigMap kore-local-golden-build", async () => {
    const runner = answering({
      [`kubectl --context ${context} delete configmap kore-local-golden-build -n ${markerNamespace} --ignore-not-found`]:
        { stdout: "" },
      [`kubectl --context ${context} create configmap kore-local-golden-build -n ${markerNamespace} --from-literal=templateName=${template}`]:
        { stdout: `configmap/kore-local-golden-build created` },
    });

    const golden = kubectlGoldenJobs(
      { runner, kubeContext: context },
      namespaces,
      clock(),
    );

    await golden.writeMarker(template);

    expect(runner.calls).toHaveLength(2);
  });
});
