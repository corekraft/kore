import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const digest = `sha256:${"0".repeat(64)}`;
const image = `ghcr.io/corekraft/kore/canary-prober@${digest}`;
const baseURL = "http://service-page.kore.internal";
const valid = ["--set", `image=${image}`, "--set", `baseURL=${baseURL}`];

async function render(...args: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "canary-prober",
    join(root, "infra/charts/canary-prober"),
    ...args,
  ]);
  return stdout;
}

function documents(rendered: string): string[] {
  return rendered.split(/^---$/m).filter((doc) => /^kind: /m.test(doc));
}

function cronJob(rendered: string): string {
  const jobs = documents(rendered).filter((doc) =>
    /^kind: CronJob$/m.test(doc),
  );
  assert.equal(jobs.length, 1, "the chart renders exactly one CronJob");
  return jobs[0]!;
}

function envValue(job: string, name: string): string | undefined {
  return new RegExp(`name: ${name}, value: "([^"]*)"`).exec(job)?.[1];
}

test("the chart renders exactly one object, a CronJob named canary-prober that runs each minute", async () => {
  const rendered = await render(...valid);
  assert.deepEqual(
    documents(rendered).map((doc) => /^kind: (\S+)$/m.exec(doc)?.[1]),
    ["CronJob"],
  );
  const job = cronJob(rendered);
  expect(job).toMatch(/^  name: canary-prober$/m);
  expect(job).toMatch(/^  schedule: "\* \* \* \* \*"$/m);
});

test("the CronJob's concurrencyPolicy is Forbid, so it skips a run while one is still active", async () => {
  expect(cronJob(await render(...valid))).toMatch(
    /^  concurrencyPolicy: Forbid$/m,
  );
});

test("the container's memory request equals its memory limit, so the pod is Guaranteed for memory", async () => {
  const memory = [
    ...cronJob(await render(...valid)).matchAll(/memory: "([^"]+)"/g),
  ].map((match) => match[1]);
  expect(memory).toHaveLength(2);
  expect(memory[0]).toMatch(/\S/);
  expect(memory[1]).toBe(memory[0]);
});

test("the container runs as a non-root user with a read-only root file system and no privilege escalation", async () => {
  const job = cronJob(await render(...valid));
  expect(job).toContain("runAsNonRoot: true");
  expect(job).toContain("runAsUser: 65534");
  expect(job).toContain("readOnlyRootFilesystem: true");
  expect(job).toContain("allowPrivilegeEscalation: false");
  expect(job).toContain("capabilities: {drop: [ALL]}");
});

test("the image is a digest reference: the placeholder digest renders as given, and a tagged reference is refused", async () => {
  const job = cronJob(await render(...valid));
  expect(job).toContain(`image: "${image}"`);
  await expect(
    render(
      "--set",
      "image=ghcr.io/corekraft/kore/canary-prober:v1",
      "--set",
      `baseURL=${baseURL}`,
    ),
  ).rejects.toThrow(/must be a digest reference with no tag/);
});

test("an image digest on a registry with a port renders, so a private registry is not refused for its host", async () => {
  const withPort = `registry.kore.internal:5000/corekraft/canary-prober@${digest}`;
  const job = cronJob(
    await render("--set", `image=${withPort}`, "--set", `baseURL=${baseURL}`),
  );
  expect(job).toContain(`image: "${withPort}"`);
});

test("without an image or a base URL the chart is refused, naming the value to set", async () => {
  await expect(render("--set", `baseURL=${baseURL}`)).rejects.toThrow(
    /image must be handed in/,
  );
  await expect(render("--set", `image=${image}`)).rejects.toThrow(
    /baseURL must be handed in/,
  );
});

test("the base URL reaches the container, and the log directory defaults to /var/lib/canary/logs", async () => {
  const job = cronJob(await render(...valid));
  expect(envValue(job, "CANARY_BASE_URL")).toBe(baseURL);
  expect(envValue(job, "CANARY_LOG_DIR")).toBe("/var/lib/canary/logs");
});

test("values.schema.json refuses an unknown key", async () => {
  await expect(render(...valid, "--set", "unknownKey=1")).rejects.toThrow(
    /Additional property .*not allowed|not allowed/,
  );
});

test("the Job has an active deadline shorter than the one-minute schedule, so a hung or unscheduled pod ends and the next run is not skipped forever", async () => {
  const job = cronJob(await render(...valid));
  const deadline = /^      activeDeadlineSeconds: (\d+)$/m.exec(job)?.[1];
  assert.ok(deadline, "the Job sets activeDeadlineSeconds");
  expect(Number(deadline)).toBeGreaterThan(0);
  expect(Number(deadline)).toBeLessThan(60);
});

test("a base URL without an http or https scheme is refused, naming baseURL", async () => {
  await expect(
    render(
      "--set",
      `image=${image}`,
      "--set",
      "baseURL=service-page.kore.internal",
    ),
  ).rejects.toThrow(
    /baseURL "service-page\.kore\.internal" must start with http:\/\/ or https:\/\//,
  );
});
