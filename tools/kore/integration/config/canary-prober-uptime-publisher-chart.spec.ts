import { expect, test } from "vitest";
import {
  deployment,
  envValue,
  render,
  valid,
} from "./canary-prober-chart-support.js";
import {
  ingestUrl,
  kinds,
  publisherImage,
  publisherOn,
  uptimeJob,
} from "./canary-prober-uptime-publisher-support.js";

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

test("the uptime publisher image is a digest reference, and the container sets no command and no args", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).toContain(`image: "${publisherImage}"`);
  expect(job).not.toMatch(/^\s+command:/m);
  expect(job).not.toMatch(/^\s+args:/m);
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
      "uptimePublisher.image=ghcr.io/corekraft/kore/kore-uptime-publisher:v1",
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

test("the publisher's memory is its own value: by default the chart gives it 512Mi, not the prober's 64Mi", async () => {
  const job = uptimeJob(await render(...valid, ...publisherOn));
  expect(job).toContain('requests: {cpu: 10m, memory: "512Mi"}');
  expect(job).toContain('limits: {memory: "512Mi"}');
  expect(job).not.toContain("64Mi");
});

test("setting uptimePublisher.resources.memory sets the publisher's request and limit, and leaves the prober and the log reader at resources.memory", async () => {
  const rendered = await render(
    ...valid,
    ...publisherOn,
    "--set",
    "uptimePublisher.resources.memory=768Mi",
  );
  const job = uptimeJob(rendered);
  expect(job).toContain('requests: {cpu: 10m, memory: "768Mi"}');
  expect(job).toContain('limits: {memory: "768Mi"}');
  expect(rendered).toContain('limits: {memory: "64Mi"}');
});

test("the publisher's memory does not follow the prober's resources.memory", async () => {
  const job = uptimeJob(
    await render(...valid, ...publisherOn, "--set", "resources.memory=128Mi"),
  );
  expect(job).toContain('limits: {memory: "512Mi"}');
  expect(job).not.toContain("128Mi");
});

test("the log reader's pod carries the label the publisher's podAffinity selects, so the affinity finds the reader's node", async () => {
  const reader = deployment(await render(...valid, ...publisherOn));
  expect(reader).toMatch(
    /^  template:\n    metadata:\n      labels: \{app\.kubernetes\.io\/name: canary-log-reader\}$/m,
  );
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
