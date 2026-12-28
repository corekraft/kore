import { expect, test } from "vitest";
import {
  documentsOf,
  renderWatcherChart,
  withWatcherFlags,
} from "./backup-watcher-render-support.js";

interface Probe {
  httpGet?: { path?: string; port?: string | number };
  exec?: unknown;
  periodSeconds?: number;
  timeoutSeconds?: number;
  failureThreshold?: number;
  initialDelaySeconds?: number;
}

interface Container {
  ports?: { name?: string; containerPort?: number }[];
  env?: { name: string; value?: string }[];
  readinessProbe?: Probe;
  livenessProbe?: Probe;
}

interface Document {
  kind: string;
  metadata: { name: string };
  spec?: {
    template?: {
      metadata?: { annotations?: Record<string, string> };
      spec?: { containers?: Container[]; volumes?: unknown[] };
    };
  };
}

const watcher = "kore-backup-watcher";

async function watcherPod(extra: string[] = []) {
  const docs = documentsOf<Document>(
    renderWatcherChart(await withWatcherFlags(true, true), extra),
  );
  const deployment = docs.find(
    (doc) => doc.kind === "Deployment" && doc.metadata.name === watcher,
  );
  expect(deployment, `Deployment ${watcher} renders`).toBeDefined();
  return deployment!.spec!.template!.spec!;
}

async function watcherContainer(extra: string[] = []): Promise<Container> {
  const [container] = (await watcherPod(extra)).containers ?? [];
  return container!;
}

test("with both flags on, the watcher container sets KORE_FLAG_BACKUP_REQUEST_HOOK to on, so the watcher serves only from this Deployment", async () => {
  expect((await watcherContainer()).env).toContainEqual({
    name: "KORE_FLAG_BACKUP_REQUEST_HOOK",
    value: "on",
  });
});

test("with both flags on, the readiness probe is an HTTP GET on /readyz named probe, every 30 seconds with a 5 second timeout and 2 failures", async () => {
  const { readinessProbe } = await watcherContainer();
  expect(readinessProbe).toEqual({
    httpGet: { path: "/readyz", port: "probe" },
    periodSeconds: 30,
    timeoutSeconds: 5,
    failureThreshold: 2,
  });
  expect(readinessProbe?.exec).toBeUndefined();
});

test("with both flags on, the liveness probe is an HTTP GET on /livez named probe, every 60 seconds after 30 seconds with a 5 second timeout and 3 failures", async () => {
  expect((await watcherContainer()).livenessProbe).toEqual({
    httpGet: { path: "/livez", port: "probe" },
    initialDelaySeconds: 30,
    periodSeconds: 60,
    timeoutSeconds: 5,
    failureThreshold: 3,
  });
});

test("with both flags on, the container has one port named probe, 8081 by default", async () => {
  expect((await watcherContainer()).ports).toEqual([
    { name: "probe", containerPort: 8081 },
  ]);
});

const backedUpDatabases = JSON.stringify(["leads-db", "shop-db", "canary-db"]);

test("with both flags on, the container sets exactly four variables: KORE_WATCH_PROBE_PORT, 8081 by default, KORE_FLAG_BACKUP_REQUEST_HOOK to on, KORE_BACKUP_DATABASES, and KORE_WATCH_REQUESTS to on", async () => {
  expect((await watcherContainer()).env).toEqual([
    { name: "KORE_WATCH_PROBE_PORT", value: "8081" },
    { name: "KORE_FLAG_BACKUP_REQUEST_HOOK", value: "on" },
    { name: "KORE_BACKUP_DATABASES", value: backedUpDatabases },
    { name: "KORE_WATCH_REQUESTS", value: "on" },
  ]);
});

async function watcherAnnotations(
  extra: string[] = [],
): Promise<Record<string, string>> {
  const docs = documentsOf<Document>(
    renderWatcherChart(await withWatcherFlags(true, true), extra),
  );
  const deployment = docs.find(
    (doc) => doc.kind === "Deployment" && doc.metadata.name === watcher,
  );
  return deployment!.spec!.template!.metadata!.annotations!;
}

test("with both flags on, the watcher pod is scraped at /metrics on the probe port 8081 by default", async () => {
  expect(await watcherAnnotations()).toEqual({
    "prometheus.io/scrape": "true",
    "prometheus.io/port": "8081",
    "prometheus.io/path": "/metrics",
  });
});

test("a set backupJobs.watcherProbePort moves the scrape port with it", async () => {
  expect(
    (await watcherAnnotations(["--set", "backupJobs.watcherProbePort=9091"]))[
      "prometheus.io/port"
    ],
  ).toBe("9091");
});

test("a set backupJobs.watcherProbePort changes the container port and KORE_WATCH_PROBE_PORT together", async () => {
  const container = await watcherContainer([
    "--set",
    "backupJobs.watcherProbePort=9091",
  ]);
  expect(container.ports).toEqual([{ name: "probe", containerPort: 9091 }]);
  expect(container.env).toEqual([
    { name: "KORE_WATCH_PROBE_PORT", value: "9091" },
    { name: "KORE_FLAG_BACKUP_REQUEST_HOOK", value: "on" },
    { name: "KORE_BACKUP_DATABASES", value: backedUpDatabases },
    { name: "KORE_WATCH_REQUESTS", value: "on" },
  ]);
});

test("with both flags on and a blank backupJobs.watcherProbePort, the render refuses, naming backupJobs.watcherProbePort and its example 8081", async () => {
  const repository = await withWatcherFlags(true, true);
  expect(() =>
    renderWatcherChart(repository, [
      "--show-only",
      "templates/backup-watcher-deployment.yaml",
      "--set-string",
      "backupJobs.watcherProbePort=",
    ]),
  ).toThrow(
    /backup-watcher-deployment\.yaml:[^)]*\): backupJobs\.watcherProbePort must be set .*for example 8081, or turn/,
  );
});

test("with both flags on, the watcher pod has no volume, no volume mount, no Secret reference and no port besides probe", async () => {
  const pod = await watcherPod();
  expect(pod?.volumes).toBeUndefined();
  const text = JSON.stringify(pod);
  expect(text).not.toMatch(/volumeMounts|secretKeyRef|secretRef|"secret"/);
  expect(pod?.containers?.flatMap((c) => c.ports ?? [])).toHaveLength(1);
});

async function requestSwitchOf(hook: boolean): Promise<string | undefined> {
  const docs = documentsOf<Document>(
    renderWatcherChart(await withWatcherFlags(true, hook)),
  );
  const deployment = docs.find(
    (doc) => doc.kind === "Deployment" && doc.metadata.name === watcher,
  );
  return deployment?.spec?.template?.spec?.containers?.[0]?.env?.find(
    (entry) => entry.name === "KORE_WATCH_REQUESTS",
  )?.value;
}

test("with backup-request-hook on, KORE_WATCH_REQUESTS is on, and with it off the pod still renders with the probe port and KORE_WATCH_REQUESTS off", async () => {
  expect(await requestSwitchOf(true)).toBe("on");
  expect(await requestSwitchOf(false)).toBe("off");
  expect(renderWatcherChart(await withWatcherFlags(true, false))).toContain(
    "KORE_WATCH_PROBE_PORT",
  );
});
