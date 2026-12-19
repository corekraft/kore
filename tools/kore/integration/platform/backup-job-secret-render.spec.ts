import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import {
  ACCESS_KEY_ID,
  SECRET_ACCESS_KEY,
} from "../../src/cluster/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

const writeSecret = "backup-write";

const job = {
  schedule: "03:30",
  credentialSecret: writeSecret,
  recipients: [
    "age1aglys0k0t0veac06u7qxwnnss58830kckc6fdn4y049dzvejx4vsl2f0hu",
    "age15rqqd3c7t086rv5twzel6yf6k86qqc4p39gdgsau2d846puf94ese5axdq",
  ],
  image: `registry.example/kore-backup@sha256:${"0".repeat(64)}`,
  target: {
    endpoint: "https://s3.example.com",
    bucket: "kore-backup-test",
    region: "local",
    pathStyle: true,
    kind: "interim",
  },
  databases: [],
};

async function renderJob(
  handed: Record<string, unknown>,
): Promise<string> {
  const repository = await vpsRepository(true, copyFacts);
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  const args = helmTemplateArgs(repository, component);
  const at = args.findIndex((arg) => arg.startsWith("backupJob="));
  const withoutHanded = at < 0 ? args : [...args.slice(0, at - 1), ...args.slice(at + 1)];
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...withoutHanded,
      "--set-json",
      `backupJob=${JSON.stringify(handed)}`,
      "--show-only",
      "templates/backup-job.yaml",
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function envOf(text: string): unknown[] {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  const cronJob = JSON.parse(json);
  return cronJob.spec.jobTemplate.spec.template.spec.containers[0].env;
}

test("the job reads the write-only Secret the overlay names by secretKeyRef, under the config domain's key names, and holds no value", async () => {
  const env = envOf(await renderJob(job));
  expect(env).toContainEqual({
    name: ACCESS_KEY_ID,
    valueFrom: { secretKeyRef: { name: writeSecret, key: ACCESS_KEY_ID } },
  });
  expect(env).toContainEqual({
    name: SECRET_ACCESS_KEY,
    valueFrom: { secretKeyRef: { name: writeSecret, key: SECRET_ACCESS_KEY } },
  });
});

test("with database-backups on and no write Secret name handed in, the render refuses, naming the overlay field that declares it", async () => {
  await expect(renderJob({ ...job, credentialSecret: "" })).rejects.toThrow(
    /backupJob\.credentialSecret must be handed in by kore while database-backups is on: declare backup\.target\.credentials\.secret in the environment overlay/,
  );
  await expect(
    renderJob({ ...job, credentialSecret: undefined }),
  ).rejects.toThrow(/backupJob\.credentialSecret must be handed in by kore/);
});
