import assert from "node:assert/strict";
import { test } from "vitest";
import { freshnessNamespace } from "../../src/cluster/index.js";
import {
  copyFacts,
  renderPlatformConfig,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";
import {
  documentsOf,
  renderWatcherChart,
  withWatcherFlags,
} from "./backup-watcher-render-support.js";

interface PodSecurity {
  runAsNonRoot?: boolean;
  runAsUser?: number;
  seccompProfile?: { type?: string };
}

interface ContainerSecurity extends PodSecurity {
  allowPrivilegeEscalation?: boolean;
  privileged?: boolean;
  readOnlyRootFilesystem?: boolean;
  capabilities?: { drop?: string[] };
}

interface Container {
  name: string;
  securityContext?: ContainerSecurity;
}

interface PodSpec {
  hostNetwork?: boolean;
  securityContext?: PodSecurity;
  initContainers?: Container[];
  containers: Container[];
  volumes?: { name: string; hostPath?: unknown }[];
}

interface Workload {
  kind: string;
  metadata: { name: string; namespace: string };
  spec: {
    jobTemplate?: { spec: { template: { spec: PodSpec } } };
    template?: { spec: PodSpec };
  };
}

const jobNamespaces = ["kore-backup", freshnessNamespace];

function jobsIn(text: string): Workload[] {
  return documentsOf<Workload>(text).filter(
    (document) =>
      (document.kind === "CronJob" || document.kind === "Job") &&
      jobNamespaces.includes(document.metadata.namespace),
  );
}

function podSpecOf(workload: Workload): PodSpec {
  const template =
    workload.kind === "CronJob"
      ? workload.spec.jobTemplate?.spec.template
      : workload.spec.template;
  assert.ok(
    template,
    `${workload.kind} ${workload.metadata.namespace}/${workload.metadata.name} holds a pod template`,
  );
  return template.spec;
}

function label(workload: Workload): string {
  return `${workload.kind} ${workload.metadata.namespace}/${workload.metadata.name}`;
}

function restrictedViolations(pod: PodSpec): string[] {
  const violations: string[] = [];
  if (pod.hostNetwork === true) {
    violations.push("hostNetwork is true");
  }
  for (const volume of pod.volumes ?? []) {
    if (volume.hostPath !== undefined) {
      violations.push(`volume ${volume.name} mounts a hostPath`);
    }
  }
  for (const container of [...(pod.initContainers ?? []), ...pod.containers]) {
    const security: ContainerSecurity = {
      ...pod.securityContext,
      ...container.securityContext,
    };
    const where = `container ${container.name}`;
    if (security.runAsNonRoot !== true) {
      violations.push(`${where} does not set runAsNonRoot true`);
    }
    if (security.allowPrivilegeEscalation !== false) {
      violations.push(`${where} does not set allowPrivilegeEscalation false`);
    }
    if (!(security.capabilities?.drop ?? []).includes("ALL")) {
      violations.push(`${where} does not drop capability ALL`);
    }
    if (security.seccompProfile?.type !== "RuntimeDefault") {
      violations.push(
        `${where} does not set seccompProfile type RuntimeDefault`,
      );
    }
    if (security.privileged === true) {
      violations.push(`${where} runs privileged`);
    }
  }
  return violations;
}

test("with database-backups on, the render holds the CronJob kore-backup-daily as the only Job in kore-backup or the freshness namespace", async () => {
  const rendered = renderPlatformConfig(await vpsRepository(true, copyFacts));
  assert.deepEqual(jobsIn(rendered).map(label), [
    "CronJob kore-backup/kore-backup-daily",
  ]);
});

test("with database-backups on, each pod spec of a Job in kore-backup or the freshness namespace passes the restricted rules", async () => {
  const rendered = renderPlatformConfig(await vpsRepository(true, copyFacts));
  assert.deepEqual(
    jobsIn(rendered).map((workload) => [
      label(workload),
      restrictedViolations(podSpecOf(workload)),
    ]),
    [["CronJob kore-backup/kore-backup-daily", []]],
  );
});

test("with database-backups off, the render holds no Job in kore-backup or the freshness namespace", async () => {
  const rendered = renderPlatformConfig(await vpsRepository(false));
  assert.deepEqual(jobsIn(rendered), []);
});

test("the restricted check reports each rule a pod spec breaks, by container name", () => {
  const pod: PodSpec = {
    hostNetwork: true,
    volumes: [{ name: "host-root", hostPath: { path: "/" } }],
    containers: [
      {
        name: "backup",
        securityContext: {
          runAsNonRoot: false,
          allowPrivilegeEscalation: true,
          privileged: true,
          capabilities: { drop: ["NET_RAW"] },
          seccompProfile: { type: "Unconfined" },
        },
      },
    ],
  };
  assert.deepEqual(restrictedViolations(pod), [
    "hostNetwork is true",
    "volume host-root mounts a hostPath",
    "container backup does not set runAsNonRoot true",
    "container backup does not set allowPrivilegeEscalation false",
    "container backup does not drop capability ALL",
    "container backup does not set seccompProfile type RuntimeDefault",
    "container backup runs privileged",
  ]);
});

test("the restricted check accepts a pod-level runAsNonRoot and seccompProfile with container-level escalation and capability rules", () => {
  const pod: PodSpec = {
    securityContext: {
      runAsNonRoot: true,
      seccompProfile: { type: "RuntimeDefault" },
    },
    containers: [
      {
        name: "backup",
        securityContext: {
          allowPrivilegeEscalation: false,
          capabilities: { drop: ["ALL"] },
        },
      },
    ],
  };
  assert.deepEqual(restrictedViolations(pod), []);
});

const watcher = "kore-backup-watcher";

async function watcherPod(): Promise<PodSpec> {
  const text = renderWatcherChart(await withWatcherFlags(true, true));
  const deployment = documentsOf<Workload>(text).find(
    (document) =>
      document.kind === "Deployment" && document.metadata.name === watcher,
  );
  assert.ok(deployment, `Deployment ${watcher} renders`);
  return podSpecOf(deployment);
}

function watcherSecurity(pod: PodSpec): ContainerSecurity {
  const [container] = pod.containers;
  assert.ok(container, "the watcher pod holds its container");
  return { ...pod.securityContext, ...container.securityContext };
}

test("with both watcher flags on, the watcher Deployment's pod passes the restricted rules", async () => {
  assert.deepEqual(restrictedViolations(await watcherPod()), []);
});

test("with both watcher flags on, the watcher runs as user 65532 and sets runAsNonRoot true", async () => {
  const security = watcherSecurity(await watcherPod());
  assert.equal(security.runAsUser, 65532);
  assert.equal(security.runAsNonRoot, true);
});

test("with both watcher flags on, the watcher seccomp profile is RuntimeDefault", async () => {
  const security = watcherSecurity(await watcherPod());
  assert.equal(security.seccompProfile?.type, "RuntimeDefault");
});

test("with both watcher flags on, the watcher forbids privilege escalation", async () => {
  const security = watcherSecurity(await watcherPod());
  assert.equal(security.allowPrivilegeEscalation, false);
});

test("with both watcher flags on, the watcher root filesystem is read-only", async () => {
  const security = watcherSecurity(await watcherPod());
  assert.equal(security.readOnlyRootFilesystem, true);
});

test("with both watcher flags on, the watcher drops every capability", async () => {
  const security = watcherSecurity(await watcherPod());
  assert.deepEqual(security.capabilities?.drop, ["ALL"]);
});
