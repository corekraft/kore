import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { findRoot } from "../../../src/config/index.js";
import {
  dailyJobTemplate,
  type JobSpec,
} from "./backup-watcher-render-support.js";

const namespace = "kore-backup";
const dailyCronJob = "kore-backup-daily";
const watcherRunLabel = "kore.dev/backup-namespace";
const watcherRequestLabel = "kore.dev/backup-request";
const otherImage = `registry.example/other@sha256:${"1".repeat(64)}`;

const backupNamespace = {
  apiVersion: "v1",
  kind: "Namespace",
  metadata: {
    name: namespace,
    labels: { "platform.kore.dev/activation-generation": "1" },
  },
};

interface WatcherJob {
  apiVersion: string;
  kind: string;
  metadata: { name: string; namespace: string; labels: Record<string, string> };
  spec: JobSpec;
}

interface Violation {
  msg: string;
  enforcementAction: string;
  constraint: { metadata: { name: string } };
  violatingObject: { kind: string };
}

let template: JobSpec;

function watcherJob(spec: JobSpec): WatcherJob {
  return {
    apiVersion: "batch/v1",
    kind: "Job",
    metadata: {
      name: `${dailyCronJob}-request-leads--vps`,
      namespace,
      labels: {
        [watcherRunLabel]: "leads--vps",
        [watcherRequestLabel]: "leads-backup",
      },
    },
    spec,
  };
}

function withPod(change: Record<string, unknown>): WatcherJob {
  const spec = structuredClone(template);
  Object.assign(spec.template.spec, change);
  return watcherJob(spec);
}

function withImage(image: string): WatcherJob {
  const spec = structuredClone(template);
  spec.template.spec.containers = spec.template.spec.containers.map(
    (container) => ({ ...container, image }),
  );
  return watcherJob(spec);
}

async function verdict(job: WatcherJob): Promise<Violation[]> {
  const root = await findRoot();
  const configured = (process.env.KORE_GATEKEEPER_PATHS ?? "")
    .split(":")
    .filter((path) => path !== "");
  const policyPaths = (
    configured.length > 0
      ? configured
      : [
          "infra/policies/gatekeeper/templates",
          "infra/policies/gatekeeper/constraints",
        ]
  ).map((path) => resolve(root, path));
  const directory = await mkdtemp(join(tmpdir(), "backup-watcher-job-"));
  try {
    const file = join(directory, "job.json");
    await writeFile(
      file,
      [backupNamespace, job].map((object) => JSON.stringify(object)).join("\n"),
    );
    const result = spawnSync(
      "gator",
      [
        "test",
        ...policyPaths.flatMap((path) => ["--filename", path]),
        "--filename",
        file,
        "--output",
        "json",
      ],
      { cwd: root, encoding: "utf8", input: "" },
    );
    const { stdout } = result;
    if (result.error || (stdout.trim() === "" && result.status !== 0)) {
      throw new Error(
        `gator gave no verdict (${result.error?.message ?? result.stderr}): run mise install to get the pinned gator, then run the spec again`,
      );
    }
    const all =
      (JSON.parse(stdout.trim() || "null") as Violation[] | null) ?? [];
    return all.filter(
      (violation) =>
        violation.violatingObject.kind === "Job" &&
        violation.enforcementAction === "deny",
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const missingRule = (what: string): string =>
  `no admission rule in infra/policies/gatekeeper refuses a Job that the backup watcher creates in ${namespace} ${what}: ask the policy product for the rule of the ticket "Admit a Job that the backup watcher creates only when it matches the daily backup CronJob template"`;

describe.runIf(process.env.KORE_CONTRACT_RUN === "1")(
  "backup watcher Job admission contract",
  () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    beforeAll(async () => {
      template = await dailyJobTemplate(dailyCronJob);
    });

    test("the policy admits a watcher Job with the serviceAccountName and the pinned image of the daily CronJob template", async () => {
      const job = withPod({});
      expect(job.spec.template.spec.serviceAccountName).toBe(dailyCronJob);
      expect(await verdict(job)).toEqual([]);
    });

    test("the policy refuses a watcher Job that runs another image than the one the daily CronJob template pins", async () => {
      const violations = await verdict(withImage(otherImage));
      expect(
        violations.length,
        missingRule("with another image"),
      ).toBeGreaterThan(0);
    });

    test("the policy refuses a watcher Job that runs as another ServiceAccount of the namespace than the daily CronJob template names", async () => {
      const violations = await verdict(
        withPod({ serviceAccountName: "kore-backup-other" }),
      );
      expect(
        violations.length,
        missingRule("with another serviceAccountName"),
      ).toBeGreaterThan(0);
    });

    test("a path list in KORE_GATEKEEPER_PATHS that holds a rule denying another image makes the policy refuse Job B and admit Job A", async () => {
      vi.stubEnv(
        "KORE_GATEKEEPER_PATHS",
        "tools/kore/integration/contracts/platform-releases/fixtures",
      );
      expect(await verdict(withPod({}))).toEqual([]);
      expect((await verdict(withImage(otherImage))).length).toBeGreaterThan(0);
    });
  },
);
