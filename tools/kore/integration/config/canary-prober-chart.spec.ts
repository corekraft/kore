import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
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

function claim(rendered: string): string {
  const claims = documents(rendered).filter((doc) =>
    /^kind: PersistentVolumeClaim$/m.test(doc),
  );
  assert.equal(claims.length, 1, "the chart renders exactly one claim");
  return claims[0]!;
}

function deployment(rendered: string): string {
  const deployments = documents(rendered).filter((doc) =>
    /^kind: Deployment$/m.test(doc),
  );
  assert.equal(
    deployments.length,
    1,
    "the chart renders exactly one Deployment",
  );
  return deployments[0]!;
}

function mountPath(job: string, volume: string): string | undefined {
  return new RegExp(`\\{name: ${volume}, mountPath: "([^"]*)"\\}`).exec(
    job,
  )?.[1];
}

test("the chart renders a CronJob named canary-prober that runs each minute, a log reader, and one claim for its logs", async () => {
  const rendered = await render(...valid);
  assert.deepEqual(
    documents(rendered).map((doc) => /^kind: (\S+)$/m.exec(doc)?.[1]),
    ["PersistentVolumeClaim", "Deployment", "CronJob"],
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

test("the claim is a ReadWriteOnce claim named canary-prober-logs, in the retained storage class kore-retained", async () => {
  const pvc = claim(await render(...valid));
  expect(pvc).toMatch(/^  name: canary-prober-logs$/m);
  expect(pvc).toMatch(/^  storageClassName: kore-retained$/m);
  expect(pvc).toMatch(/^  accessModes: \[ReadWriteOnce\]$/m);
});

test("the claim carries the label platform.kore.dev/retention=Retain, so the retained-data gates see it", async () => {
  expect(claim(await render(...valid))).toMatch(
    /^  labels:\n    app\.kubernetes\.io\/name: canary-prober\n    platform\.kore\.dev\/retention: Retain$/m,
  );
});

test("logDirectory must be an absolute path, so an empty or relative value is refused before any apply", async () => {
  await expect(render(...valid, "--set", "logDirectory=logs")).rejects.toThrow(
    /at '\/logDirectory': 'logs' does not match pattern/,
  );
  await expect(render(...valid, "--set", "logDirectory=")).rejects.toThrow(
    /at '\/logDirectory': '' does not match pattern/,
  );
});

test("the claim asks for 1Gi by default, and logStorage.size sets another size", async () => {
  expect(claim(await render(...valid))).toContain('requests: {storage: "1Gi"}');
  expect(
    claim(await render(...valid, "--set", "logStorage.size=5Gi")),
  ).toContain('requests: {storage: "5Gi"}');
});

test("logStorage.size must be a whole number of Mi or Gi, and any other form is refused, naming the value", async () => {
  await expect(
    render(...valid, "--set", "logStorage.size=big"),
  ).rejects.toThrow(
    /at '\/logStorage\/size': 'big' does not match pattern '\^\[1-9\]\[0-9\]\*\(Mi\|Gi\)\$'/,
  );
});

test("values.schema.json refuses an unknown key inside logStorage, naming the key", async () => {
  await expect(
    render(...valid, "--set", "logStorage.retain=true"),
  ).rejects.toThrow(
    /at '\/logStorage': additional properties 'retain' not allowed/,
  );
});

test("the CronJob mounts the claim at /var/lib/canary/logs, the path CANARY_LOG_DIR names", async () => {
  const job = cronJob(await render(...valid));
  expect(mountPath(job, "canary-prober-logs")).toBe("/var/lib/canary/logs");
  expect(mountPath(job, "canary-prober-logs")).toBe(
    envValue(job, "CANARY_LOG_DIR"),
  );
});

test("the CronJob's volume is the claim, so a restarted pod mounts the same logs", async () => {
  const job = cronJob(await render(...valid));
  expect(job).toContain(
    "{name: canary-prober-logs, persistentVolumeClaim: {claimName: canary-prober-logs}}",
  );
  expect(claim(await render(...valid))).toMatch(
    /^  name: canary-prober-logs$/m,
  );
});

test("a log directory override moves the mount with it, so the prober and its claim keep one path", async () => {
  const job = cronJob(
    await render(...valid, "--set", "logDirectory=/srv/canary"),
  );
  expect(mountPath(job, "canary-prober-logs")).toBe("/srv/canary");
  expect(envValue(job, "CANARY_LOG_DIR")).toBe("/srv/canary");
});

test("the pod's fsGroup is the prober's user, so the non-root container can write the claim", async () => {
  expect(cronJob(await render(...valid))).toMatch(
    /^            fsGroup: 65534$/m,
  );
});

test("the log reader is a Deployment named canary-log-reader with one replica", async () => {
  const reader = deployment(await render(...valid));
  expect(reader).toMatch(/^  name: canary-log-reader$/m);
  expect(reader).toMatch(/^  replicas: 1$/m);
});

test("the log reader's label app.kubernetes.io/name is canary-log-reader, on the Deployment and on the pod it selects", async () => {
  const reader = deployment(await render(...valid));
  expect(reader).toMatch(
    /^  labels: \{app\.kubernetes\.io\/name: canary-log-reader\}$/m,
  );
  expect(reader).toMatch(
    /^  selector: \{matchLabels: \{app\.kubernetes\.io\/name: canary-log-reader\}\}$/m,
  );
  expect(reader).toMatch(
    /^      labels: \{app\.kubernetes\.io\/name: canary-log-reader\}$/m,
  );
});

test("the log reader mounts the claim read-only at the log directory", async () => {
  const reader = deployment(await render(...valid));
  expect(reader).toContain(
    "{name: canary-prober-logs, persistentVolumeClaim: {claimName: canary-prober-logs}}",
  );
  expect(reader).toContain(
    '{name: canary-prober-logs, mountPath: "/var/lib/canary/logs", readOnly: true}',
  );
});

test("the log reader's mount follows a log directory override", async () => {
  const reader = deployment(
    await render(...valid, "--set", "logDirectory=/srv/canary"),
  );
  expect(reader).toContain(
    '{name: canary-prober-logs, mountPath: "/srv/canary", readOnly: true}',
  );
});

test("the log reader's memory request equals its memory limit", async () => {
  const memory = [
    ...deployment(await render(...valid)).matchAll(/memory: "([^"]+)"/g),
  ].map((match) => match[1]);
  expect(memory).toHaveLength(2);
  expect(memory[0]).toMatch(/\S/);
  expect(memory[1]).toBe(memory[0]);
});

test("the log reader runs as a non-root user with a read-only root file system, no privilege escalation and all capabilities dropped", async () => {
  const reader = deployment(await render(...valid));
  expect(reader).toContain("runAsNonRoot: true");
  expect(reader).toContain("runAsUser: 65534");
  expect(reader).toContain("readOnlyRootFilesystem: true");
  expect(reader).toContain("allowPrivilegeEscalation: false");
  expect(reader).toContain("capabilities: {drop: [ALL]}");
});

test("the log reader is Ready only when node can list the log directory", async () => {
  expect(deployment(await render(...valid))).toContain(
    'readinessProbe: {exec: {command: ["/nodejs/bin/node", "-e", "require(\'fs\').readdirSync(process.argv[1])", "/var/lib/canary/logs"]}',
  );
});

test("the CronJob's pod runs only on the node the log reader runs on, since the claim is ReadWriteOnce", async () => {
  const job = cronJob(await render(...valid));
  expect(job).toContain("requiredDuringSchedulingIgnoredDuringExecution:");
  expect(job).toContain(
    "labelSelector: {matchLabels: {app.kubernetes.io/name: canary-log-reader}}",
  );
  expect(job).toContain("topologyKey: kubernetes.io/hostname");
});

test("the log reader sets no PATH, since the prober image has no busybox shell", async () => {
  const reader = deployment(await render(...valid));
  expect(envValue(reader, "PATH")).toBeUndefined();
  expect(reader).not.toContain("/busybox");
});

test("the log reader runs node to wait and does nothing else", async () => {
  expect(deployment(await render(...valid))).toContain(
    'command: ["/nodejs/bin/node", "-e", "setInterval(() => {}, 3600000)"]',
  );
});

test("the log reader runs the CronJob's image value, and the chart renders no second image value", async () => {
  const rendered = await render(...valid);
  expect(deployment(rendered)).toContain(`image: "${image}"`);
  expect(cronJob(rendered)).toContain(`image: "${image}"`);
  expect(rendered.match(/^\s*image: /gm)).toHaveLength(2);
});

test("the chart README states that the logs have no backup", async () => {
  const readme = await readFile(
    join(await findRoot(), "infra/charts/canary-prober/README.md"),
    "utf8",
  );
  expect(readme).toMatch(/The logs have no backup\./);
});
