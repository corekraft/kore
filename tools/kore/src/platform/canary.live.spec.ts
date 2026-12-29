import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { loadRepository, type Repository } from "../config/index.js";
import { readAppImageLock } from "../images/index.js";
import {
  CommandError,
  ProcessRunner,
  environmentStatePath,
  type Runner,
} from "../runtime/index.js";
import { recordOfDay, servedByLockedDigest } from "./canary-live-checks.js";
import { live } from "./identity-live.js";

const context = "kore-vps";
const kubectlTimeoutMs = 30_000;
const reportTimeoutMs = 120_000;
const pollMs = 10_000;
const pollDeadlineMs = 3 * 60 * 1000;
const minuteWaitMs = 5_000;

interface EndpointSlices {
  items?: { endpoints?: { conditions?: { ready?: unknown } }[] | null }[];
}

interface PodList {
  items?: { spec?: { containers?: { name: string; image: string }[] } }[];
}

interface CanaryReport {
  days: {
    day: string;
    records: number;
    downMinutes: { minute: string; reason: string }[];
    excludedMinutes: { minute: string }[];
  }[];
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const minuteOf = (date: Date) => `${date.toISOString().slice(0, 16)}Z`;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

async function kubectl(runner: Runner, args: string[]): Promise<string> {
  const result = await runner.run("kubectl", ["--context", context, ...args], {
    capture: true,
    timeoutMs: kubectlTimeoutMs,
  });
  return result.stdout;
}

function minuteOfLine(line: string): string | undefined {
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (typeof record !== "object" || record === null) {
    return undefined;
  }
  const minute = (record as { minute?: unknown }).minute;
  return typeof minute === "string" ? minute : undefined;
}

async function readDayFile(runner: Runner, day: string): Promise<string> {
  return kubectl(runner, [
    "-n",
    "canary-prober",
    "exec",
    "deploy/canary-log-reader",
    "--",
    "cat",
    `/var/lib/canary/logs/${day}`,
  ]);
}

async function recordSince(
  runner: Runner,
  startMinute: string,
): Promise<string> {
  const deadline = Date.now() + pollDeadlineMs;
  let lastError: string | undefined;
  for (;;) {
    const day = dayOf(new Date());
    try {
      const stdout = await readDayFile(runner, day);
      const lines = stdout.split("\n").filter((line) => {
        const minute = minuteOfLine(line);
        return minute !== undefined && minute >= startMinute;
      });
      const line = recordOfDay(lines, day);
      const minute = line === undefined ? undefined : minuteOfLine(line);
      if (minute !== undefined) {
        return minute;
      }
    } catch (error) {
      if (!(error instanceof CommandError)) {
        throw error;
      }
      lastError = messageOf(error);
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `The canary log for day ${dayOf(new Date())} has no record since ${startMinute} after 3 minutes. Check that the canary-prober CronJob runs and that its pods are ready.${lastError === undefined ? "" : ` The last kubectl error: ${lastError}`}`,
      );
    }
    await sleep(pollMs);
  }
}

async function assertServiceServesLock(
  runner: Runner,
  repository: Repository,
): Promise<void> {
  const slices = JSON.parse(
    await kubectl(runner, [
      "-n",
      "canary",
      "get",
      "endpointslices",
      "-l",
      "kubernetes.io/service-name=undercurrent",
      "-o",
      "json",
    ]),
  ) as EndpointSlices;
  const ready = (slices.items ?? []).some((slice) =>
    (slice.endpoints ?? []).some(
      (endpoint) => endpoint.conditions?.ready === true,
    ),
  );
  assert.ok(
    ready,
    `No endpoint of the undercurrent Service is ready in the canary namespace. Check that its pods run and pass their readiness probe: kubectl --context ${context} -n canary get endpointslices -l kubernetes.io/service-name=undercurrent`,
  );

  const pods = JSON.parse(
    await kubectl(runner, [
      "-n",
      "canary",
      "get",
      "pods",
      "-l",
      "app.kubernetes.io/name=undercurrent-bff",
      "-o",
      "json",
    ]),
  ) as PodList;
  const images = (pods.items ?? []).flatMap((pod) =>
    (pod.spec?.containers ?? [])
      .filter((container) => container.name === "bff")
      .map((container) => container.image),
  );

  const lock = await readAppImageLock(repository.root, "vps");
  const service = lock?.services["undercurrent"];
  if (service === undefined) {
    throw new Error(
      `The app image lock has no entry for the undercurrent service. The lock command refuses unless golden-path-app-images and app-image-trust are both on for vps, so turn on each one that is off first. Then run kore images lock --environment vps --service undercurrent --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex> --source <folder>, which writes the entry to ${environmentStatePath(repository.root, "vps", "app-images.lock.json")}, then rerun this spec.`,
    );
  }
  const lockedDigest = service.components.bff.digest;
  assert.ok(
    servedByLockedDigest(images, [lockedDigest]),
    `The undercurrent bff pods run the images ${images.join(", ") || "none"}, not the locked digest ${lockedDigest}. Roll the bff pods to the locked digest, then rerun this spec.`,
  );
}

async function reportOfDay(
  runner: Runner,
  checkout: string,
  day: string,
): Promise<CanaryReport> {
  let stdout: string;
  try {
    const result = await runner.run(
      process.execPath,
      [
        resolve(checkout, "skills/bin/harness.mjs"),
        "canary",
        "report",
        "--from",
        day,
        "--context",
        context,
      ],
      { cwd: checkout, capture: true, timeoutMs: reportTimeoutMs },
    );
    stdout = result.stdout;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    throw new Error(
      `The canary report failed. Run mise run harness-build if the harness bundle is missing or old. ${messageOf(error)}`,
      { cause: error },
    );
  }
  return JSON.parse(stdout) as CanaryReport;
}

function assertMinuteCounted(report: CanaryReport, minute: string): void {
  const reportDay = minute.slice(0, 10);
  const counted = report.days.find((entry) => entry.day === reportDay);
  assert.ok(
    counted !== undefined,
    `The canary report has no entry for day ${reportDay}, so it does not read the record at ${minute}. Check the canary log reader in the canary-prober namespace.`,
  );
  assert.ok(
    counted.records >= 1,
    `The canary report counts ${counted.records} records on ${reportDay}, but the log holds the record at ${minute}. Check the canary report's reading of the day file.`,
  );
  assert.ok(
    !counted.excludedMinutes.some((item) => item.minute === minute),
    `The canary report lists minute ${minute} in excludedMinutes, so the record at that minute does not count as up. Check the declared exclusions that cover ${minute}.`,
  );
  assert.ok(
    !counted.downMinutes.some(
      (item) => item.minute === minute && item.reason === "missing",
    ),
    `The canary report lists minute ${minute} in downMinutes with reason missing, although the log holds its record. Check how the canary report reads the record at ${minute}.`,
  );
}

test(
  "the undercurrent Service serves its locked image, and the canary report counts the prober's new minute",
  live,
  async () => {
    const repository = await loadRepository("vps");
    assert.equal(
      repository.environment.kubeContext,
      context,
      `The vps environment names the kubectl context ${repository.environment.kubeContext}, not ${context}. Set kubeContext to ${context} for the vps environment before this spec runs.`,
    );
    const runner = new ProcessRunner();
    const checkout = resolve(process.cwd(), "../..");

    await assertServiceServesLock(runner, repository);

    const startMinute = minuteOf(new Date());
    const minute = await recordSince(runner, startMinute);
    while (minuteOf(new Date()) <= minute) {
      await sleep(minuteWaitMs);
    }

    const report = await reportOfDay(runner, checkout, minute.slice(0, 10));
    assertMinuteCounted(report, minute);
  },
);
