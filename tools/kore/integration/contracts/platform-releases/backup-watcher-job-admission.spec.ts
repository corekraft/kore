import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, expect, test } from "vitest";
import { findRoot } from "../../../src/config/index.js";
import {
  copyFacts,
  renderPlatformConfig,
  vpsRepository,
} from "../secrets/backup-copy-support.js";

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

type Record_ = Record<string, any>;

interface Violation {
  msg: string;
  enforcementAction: string;
  constraint: { metadata: { name: string } };
  violatingObject: { kind: string };
}

let template: Record_;

function dailyJobTemplate(rendered: string): Record_ {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: rendered,
    encoding: "utf8",
  });
  const cron = json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): Record_ => JSON.parse(line))
    .find(
      (document) =>
        document.kind === "CronJob" && document.metadata.name === dailyCronJob,
    );
  assert.ok(cron, `the render holds the CronJob ${dailyCronJob}`);
  return cron.spec.jobTemplate.spec;
}

function watcherJob(spec: Record_): Record_ {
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

function withPod(change: Record_): Record_ {
  const spec = structuredClone(template);
  Object.assign(spec.template.spec, change);
  return watcherJob(spec);
}

function withImage(image: string): Record_ {
  const spec = structuredClone(template);
  spec.template.spec.containers[0].image = image;
  return watcherJob(spec);
}

async function verdict(job: Record_): Promise<Violation[]> {
  const root = await findRoot();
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
        "--filename",
        join(root, "infra/policies/gatekeeper/templates"),
        "--filename",
        join(root, "infra/policies/gatekeeper/constraints"),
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
    const all = stdout.trim() === "" ? [] : (JSON.parse(stdout) as Violation[]);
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

beforeAll(async () => {
  template = dailyJobTemplate(
    renderPlatformConfig(await vpsRepository(true, copyFacts)),
  );
});

test("the policy admits a watcher Job with the serviceAccountName and the pinned image of the daily CronJob template", async () => {
  const job = withPod({});
  expect(job.spec.template.spec.serviceAccountName).toBe(dailyCronJob);
  expect(await verdict(job)).toEqual([]);
});

test("the policy refuses a watcher Job that runs another image than the one the daily CronJob template pins", async () => {
  const violations = await verdict(withImage(otherImage));
  expect(violations.length, missingRule("with another image")).toBeGreaterThan(
    0,
  );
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
