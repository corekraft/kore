import assert from "node:assert/strict";
import { expect, test } from "vitest";
import {
  deployment,
  digest,
  documents,
  envValue,
  image,
  render,
  valid,
} from "./canary-prober-chart-support.js";

const publisherImage = `ghcr.io/corekraft/kore/uptime-publisher@${digest}`;
const ingestUrl =
  "https://undercurrent.canary.nonprod.corekraft.ca/api/cockpit/snapshots";
const publisherOn = [
  "--set",
  "uptimePublisher.enabled=true",
  "--set",
  `uptimePublisher.image=${publisherImage}`,
  "--set",
  `uptimePublisher.ingestUrl=${ingestUrl}`,
  "--set",
  "uptimePublisher.environment=nonprod",
];

function uptimeJob(rendered: string): string {
  const found = documents(rendered).filter(
    (doc) =>
      /^kind: CronJob$/m.test(doc) && /^  name: uptime-publisher$/m.test(doc),
  );
  assert.equal(
    found.length,
    1,
    "the chart renders one uptime-publisher CronJob",
  );
  return found[0]!;
}

function kinds(rendered: string): (string | undefined)[] {
  return documents(rendered).map((doc) => /^kind: (\S+)$/m.exec(doc)?.[1]);
}

test("with uptimePublisher.enabled left false, the chart renders no uptime-publisher CronJob", async () => {
  expect(kinds(await render(...valid))).toEqual([
    "PersistentVolumeClaim",
    "Deployment",
    "CronJob",
  ]);
});

test("with uptimePublisher.enabled true, the chart renders an uptime-publisher CronJob that runs each minute and never overlaps itself", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).toMatch(/^  schedule: "\* \* \* \* \*"$/m);
  expect(job).toMatch(/^  concurrencyPolicy: Forbid$/m);
});

test("the uptime publisher image is a digest reference, and the job runs it with the harness uptime command", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).toContain(`image: "${publisherImage}"`);
  expect(job).toContain('command: ["harness", "cockpit", "uptime"]');
});

test("with the publisher on and no image, the chart is refused, naming uptimePublisher.image", async () => {
  await expect(
    render(
      ...valid,
      "--set",
      "uptimePublisher.enabled=true",
      "--set",
      `uptimePublisher.ingestUrl=${ingestUrl}`,
    ),
  ).rejects.toThrow(/uptimePublisher\.image must be handed in/);
});

test("with the publisher on, an image given by tag is refused, naming uptimePublisher.image", async () => {
  await expect(
    render(
      ...valid,
      "--set",
      "uptimePublisher.enabled=true",
      "--set",
      "uptimePublisher.image=ghcr.io/corekraft/kore/uptime-publisher:v1",
      "--set",
      `uptimePublisher.ingestUrl=${ingestUrl}`,
    ),
  ).rejects.toThrow(
    /uptimePublisher\.image .* must be a digest reference with no tag/,
  );
});

test("with the publisher on and no ingest URL, the chart is refused, naming uptimePublisher.ingestUrl", async () => {
  await expect(
    render(
      ...valid,
      "--set",
      "uptimePublisher.enabled=true",
      "--set",
      `uptimePublisher.image=${publisherImage}`,
    ),
  ).rejects.toThrow(/uptimePublisher\.ingestUrl must be handed in/);
});

test("with the publisher on, an ingest URL without an http or https scheme is refused, naming uptimePublisher.ingestUrl", async () => {
  await expect(
    render(
      ...valid,
      "--set",
      "uptimePublisher.enabled=true",
      "--set",
      `uptimePublisher.image=${publisherImage}`,
      "--set",
      "uptimePublisher.ingestUrl=undercurrent.canary.nonprod.corekraft.ca/api/cockpit/snapshots",
    ),
  ).rejects.toThrow(
    /uptimePublisher\.ingestUrl .* must start with http:\/\/ or https:\/\//,
  );
});

test("the publisher mounts the log claim read-only at a folder named for its environment, so the claim's logs are read but never written", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).toContain(
    '{name: canary-prober-logs, mountPath: "/var/lib/canary/nonprod", readOnly: true}',
  );
  expect(job).toContain(
    "{name: canary-prober-logs, persistentVolumeClaim: {claimName: canary-prober-logs}}",
  );
});

test("the publisher's log folder is named for its environment: the last segment of COCKPIT_LOG_DIR is the environment name", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  const logDir = envValue(job, "COCKPIT_LOG_DIR") ?? "";
  expect(logDir.split("/").at(-1)).toBe("nonprod");
});

test("the publisher's ingest URL reaches the container as COCKPIT_INGEST_URL, and COCKPIT_PUBLISH is 1", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(envValue(job, "COCKPIT_LOG_DIR")).toBe("/var/lib/canary/nonprod");
  expect(envValue(job, "COCKPIT_INGEST_URL")).toBe(ingestUrl);
  expect(envValue(job, "COCKPIT_PUBLISH")).toBe("1");
});

test("the publisher reads its credential only from the Secret cockpit-ingest, key token, and that reference is not optional", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).toContain(
    "{name: COCKPIT_INGEST_TOKEN, valueFrom: {secretKeyRef: {name: cockpit-ingest, key: token, optional: false}}}",
  );
  expect(job.match(/secretKeyRef/g)).toHaveLength(1);
});

test("the chart creates no Secret, so no credential value is ever rendered", async () => {
  const rendered = await render(...valid, ...publisherOn);
  expect(kinds(rendered)).not.toContain("Secret");
  expect(rendered).not.toMatch(/^\s*token:/m);
});

test("the chart grants the publisher no rights: it renders no ServiceAccount, Role, RoleBinding, ClusterRole or ClusterRoleBinding", async () => {
  const found = kinds(await render(...valid, ...publisherOn));
  for (const kind of [
    "ServiceAccount",
    "Role",
    "RoleBinding",
    "ClusterRole",
    "ClusterRoleBinding",
  ]) {
    expect(found).not.toContain(kind);
  }
});

test("the chart adds no NetworkPolicy, so the publisher's egress is whatever the namespace already allows", async () => {
  expect(kinds(await render(...valid, ...publisherOn))).not.toContain(
    "NetworkPolicy",
  );
});

test("a failed post fails the Job visibly: the Job never retries and its pod never restarts, so a refused run shows as a failed Job", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).toMatch(/^      backoffLimit: 0$/m);
  expect(job).toMatch(/^          restartPolicy: Never$/m);
});

test("the publisher pod runs only on the node the log reader runs on, since the claim is ReadWriteOnce", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).toContain(
    "labelSelector: {matchLabels: {app.kubernetes.io/name: canary-log-reader}}",
  );
  expect(job).toContain("topologyKey: kubernetes.io/hostname");
});

test("the publisher container runs as a non-root user with a read-only root file system and no privilege escalation", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).toContain("runAsNonRoot: true");
  expect(job).toContain("readOnlyRootFilesystem: true");
  expect(job).toContain("allowPrivilegeEscalation: false");
  expect(job).toContain("capabilities: {drop: [ALL]}");
  expect(job).toContain("automountServiceAccountToken: false");
});

test("turning the publisher on does not change the prober: its CronJob keeps the prober image and no uptime value", async () => {
  const rendered = await render(...valid, ...publisherOn);
  const prober = documents(rendered).find((doc) =>
    /^  name: canary-prober$/m.test(doc),
  );
  assert.ok(prober, "the prober CronJob still renders");
  expect(prober).toContain(`image: "${image}"`);
  expect(prober).not.toContain("COCKPIT_");
  expect(deployment(rendered)).toMatch(/^  name: canary-log-reader$/m);
});

test("values.schema.json refuses an unknown key under uptimePublisher, naming the key", async () => {
  await expect(
    render(...valid, "--set", "uptimePublisher.retries=3"),
  ).rejects.toThrow(
    /uptimePublisher.*additional properties 'retries' not allowed/,
  );
});

test("the base URL is still required and checked with the publisher on", async () => {
  await expect(
    render(
      "--set",
      `image=${image}`,
      "--set",
      "uptimePublisher.enabled=true",
      "--set",
      `uptimePublisher.image=${publisherImage}`,
      "--set",
      `uptimePublisher.ingestUrl=${ingestUrl}`,
      "--set",
      "uptimePublisher.environment=nonprod",
    ),
  ).rejects.toThrow(/baseURL must be handed in/);
});

test("with the publisher on and no environment, the chart is refused, naming uptimePublisher.environment", async () => {
  await expect(
    render(
      ...valid,
      "--set",
      "uptimePublisher.enabled=true",
      "--set",
      `uptimePublisher.image=${publisherImage}`,
      "--set",
      `uptimePublisher.ingestUrl=${ingestUrl}`,
    ),
  ).rejects.toThrow(/uptimePublisher\.environment must be handed in/);
});

test("an environment name the uptime subcommand would refuse, such as one with a capital letter, is refused by the chart", async () => {
  await expect(
    render(
      ...valid,
      ...publisherOn.filter((_, i) => i < publisherOn.length - 2),
      "--set",
      "uptimePublisher.environment=Nonprod",
    ),
  ).rejects.toThrow(
    /uptimePublisher\.environment "Nonprod" must be lowercase letters, digits and hyphens/,
  );
});
