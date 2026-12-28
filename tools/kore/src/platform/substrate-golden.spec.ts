import { describe, expect, test, vi } from "vitest";
import {
  goldenBuildNeeded,
  goldenNeedsBuild,
  parseGoldenMarker,
  recordGolden,
  recordPollMilliseconds,
  recordWaitMilliseconds,
  verifyGolden,
  type GoldenClock,
  type GoldenJobs,
  type GoldenMarker,
  type GoldenMarkerPorts,
  type GoldenRun,
  type JobRun,
} from "./substrate-golden.js";

const template = "sandbox-0123456789ab";
const otherTemplate = "sandbox-fedcba987654";
const logsCommand =
  "kubectl --context k3d-kore-local logs job/golden-digest-record-0 --namespace cron-ns";

function markerPorts(read: GoldenMarkerPorts["readMarker"]) {
  return { readMarker: vi.fn(read) } satisfies GoldenMarkerPorts;
}

function jobs(overrides: Partial<GoldenJobs> = {}) {
  return {
    readRun: vi.fn(async (): Promise<GoldenRun | undefined> => undefined),
    writeRun: vi.fn(async () => undefined),
    ledgerUris: vi.fn(async () => []),
    runCronJob: vi.fn(async (): Promise<JobRun> => ({
      succeeded: true,
      lines: ["result equal"],
      logs: logsCommand,
    })),
    writeMarker: vi.fn(async () => undefined),
    clearRun: vi.fn(async () => undefined),
    kubeContext: "k3d-kore-local",
    ...overrides,
  } satisfies GoldenJobs;
}

function steppingClock(): GoldenClock & { milliseconds(): number } {
  let now = 0;
  return {
    now: () => now,
    sleep: async (milliseconds) => {
      now += milliseconds;
    },
    milliseconds: () => now,
  };
}

describe("goldenBuildNeeded", () => {
  test("needs a golden build when no marker exists", () => {
    expect(goldenBuildNeeded(undefined, template)).toBe(true);
  });

  test("needs a golden build when the marker names another template", () => {
    const other: GoldenMarker = { templateName: otherTemplate };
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

const deleteMarker =
  "kubectl --context k3d-kore-local delete configmap kore-local-golden-build --namespace ate-system";

describe("parseGoldenMarker", () => {
  test("reads the template name from the marker ConfigMap", () => {
    const text = JSON.stringify({
      data: { templateName: template },
    });

    expect(parseGoldenMarker(text, "k3d-kore-local")).toEqual({
      templateName: template,
    });
  });

  test("refuses a marker with no template name, and gives the delete command with its context and namespace and the rerun", () => {
    expect(() =>
      parseGoldenMarker(JSON.stringify({ data: {} }), "k3d-kore-local"),
    ).toThrow(
      new RegExp(
        `kore-local-golden-build.*templateName.*${deleteMarker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}.*kore platform up --environment local`,
        "s",
      ),
    );
  });

  test("refuses a template name that is not sandbox and twelve hex characters", () => {
    const text = JSON.stringify({ data: { templateName: "sandbox-xyz" } });

    expect(() => parseGoldenMarker(text, "k3d-kore-local")).toThrow(
      /sandbox-xyz.*sandbox-<12 hexadecimal characters>.*kore platform up --environment local/s,
    );
  });

  test("refuses text that is not JSON, and gives the delete command with its context and namespace and the rerun", () => {
    expect(() => parseGoldenMarker("not json", "k3d-kore-local")).toThrow(
      /kore-local-golden-build.*not JSON.*kubectl --context k3d-kore-local delete configmap kore-local-golden-build --namespace ate-system.*kore platform up --environment local/s,
    );
  });
});

describe("recordGolden", () => {
  test("fails when the record Job adds no snapshot that the first read did not hold", async () => {
    const golden = jobs({
      ledgerUris: vi.fn(async () => ["s3://b/atespaces/a/tags/old"]),
    });

    await expect(
      recordGolden(golden, template, steppingClock()),
    ).rejects.toThrow(
      /did not hold.*kore platform up --environment local again/s,
    );
    expect(golden.runCronJob).toHaveBeenCalledWith("golden-digest-record");
  });

  test("keeps the first read of the ledger for this template, and passes when the record adds a snapshot", async () => {
    const golden = jobs({
      ledgerUris: vi
        .fn()
        .mockResolvedValueOnce(["s3://b/atespaces/a/tags/old"])
        .mockResolvedValueOnce([
          "s3://b/atespaces/a/tags/old",
          "s3://b/atespaces/a/tags/new",
        ]),
    });

    await expect(
      recordGolden(golden, template, steppingClock()),
    ).resolves.toBeUndefined();
    expect(golden.writeRun).toHaveBeenCalledWith({
      templateName: template,
      before: ["s3://b/atespaces/a/tags/old"],
    });
  });

  test("a rerun after a failed verify compares with the first read, not with a new one", async () => {
    const golden = jobs({
      readRun: vi.fn(async () => ({
        templateName: template,
        before: ["s3://b/atespaces/a/tags/old"],
      })),
      ledgerUris: vi.fn(async () => [
        "s3://b/atespaces/a/tags/old",
        "s3://b/atespaces/a/tags/new",
      ]),
    });

    await expect(
      recordGolden(golden, template, steppingClock()),
    ).resolves.toBeUndefined();
    expect(golden.writeRun).not.toHaveBeenCalled();
  });

  test("a first read for another template starts a new first read", async () => {
    const golden = jobs({
      readRun: vi.fn(async () => ({
        templateName: otherTemplate,
        before: ["s3://b/atespaces/a/tags/stale"],
      })),
      ledgerUris: vi.fn(async () => ["s3://b/atespaces/a/tags/current"]),
    });

    await expect(
      recordGolden(golden, template, steppingClock()),
    ).rejects.toThrow(/did not hold/);
    expect(golden.writeRun).toHaveBeenCalledWith({
      templateName: template,
      before: ["s3://b/atespaces/a/tags/current"],
    });
  });
});

describe("recordGolden waits for a build that finishes late", () => {
  test("runs the record again until a snapshot the first read did not hold appears, when the build finishes late", async () => {
    const old = "s3://b/atespaces/a/tags/old";
    const late = "s3://b/atespaces/a/tags/late";
    const golden = jobs({
      ledgerUris: vi
        .fn()
        .mockResolvedValueOnce([old])
        .mockResolvedValueOnce([old])
        .mockResolvedValueOnce([old])
        .mockResolvedValueOnce([old, late]),
    });

    await expect(
      recordGolden(golden, template, steppingClock()),
    ).resolves.toBeUndefined();
    expect(golden.runCronJob).toHaveBeenCalledTimes(3);
    expect(golden.writeMarker).not.toHaveBeenCalled();
  });

  test("after one hour of record runs with no new snapshot, ends red, writes no marker, and names the earlier snapshot as a possible cause", async () => {
    const golden = jobs({
      ledgerUris: vi.fn(async () => ["s3://b/atespaces/a/tags/old"]),
    });
    const clock = steppingClock();

    await expect(recordGolden(golden, template, clock)).rejects.toThrow(
      /did not hold.*one hour of record runs.*snapshot of this template.*before the build.*agent-runtime confirms.*kubectl --context k3d-kore-local patch configmap kore-local-golden-run --namespace ate-system --type merge -p '\{"data":\{"before":"\[\]"\}\}'.*kore platform up --environment local again, so that record and verify both run/s,
    );
    expect(golden.runCronJob).toHaveBeenCalledTimes(
      recordWaitMilliseconds / recordPollMilliseconds + 1,
    );
    expect(clock.milliseconds()).toBe(recordWaitMilliseconds);
    expect(golden.writeMarker).not.toHaveBeenCalled();
  });

  test("a record Job that failed ends red, and the message names its last line", async () => {
    const golden = jobs({
      runCronJob: vi.fn(async () => ({
        succeeded: false,
        lines: ["Cannot reach the store"],
        logs: logsCommand,
      })),
    });

    await expect(
      recordGolden(golden, template, steppingClock()),
    ).rejects.toThrow(
      /Cannot reach the store.*kubectl --context k3d-kore-local logs job\/golden-digest-record-0 --namespace cron-ns.*kore platform up --environment local again/s,
    );
  });
});

describe("verifyGolden", () => {
  test("writes the marker and clears the run only after verify ends with result equal", async () => {
    const golden = jobs({
      runCronJob: vi.fn(async () => ({
        succeeded: true,
        lines: ["s3://b/x/y/z ok", "result equal"],
        logs: logsCommand,
      })),
    });

    await verifyGolden(golden, template);

    expect(golden.writeMarker).toHaveBeenCalledWith(template);
    expect(golden.clearRun).toHaveBeenCalledTimes(1);
  });

  test("writes no marker, keeps the run, and names the last line when verify ends with result different", async () => {
    const golden = jobs({
      runCronJob: vi.fn(async () => ({
        succeeded: false,
        lines: ["tag/object different", "result different"],
        logs: logsCommand,
      })),
    });

    await expect(verifyGolden(golden, template)).rejects.toThrow(
      /result different/,
    );
    expect(golden.writeMarker).not.toHaveBeenCalled();
    expect(golden.clearRun).not.toHaveBeenCalled();
  });
});
