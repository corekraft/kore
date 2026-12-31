import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import type { Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

const recipients = [
  "age1aglys0k0t0veac06u7qxwnnss58830kckc6fdn4y049dzvejx4vsl2f0hu",
  "age15rqqd3c7t086rv5twzel6yf6k86qqc4p39gdgsau2d846puf94ese5axdq",
];

const job = {
  schedule: "03:30",
  credentialSecret: "kore-backup-target-test",
  recipients,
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

function withoutKoreJob(args: string[]): string[] {
  const index = args.findIndex((arg) => arg.startsWith("backupJob="));
  return index < 0
    ? args
    : [...args.slice(0, index - 1), ...args.slice(index + 1)];
}

function render(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...withoutKoreJob(helmTemplateArgs(repository, component)),
      "--set-json",
      `backupJob=${JSON.stringify(job)}`,
      "--show-only",
      "templates/backup-job.yaml",
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function podOf(text: string): {
  volumes: unknown[];
  containers: { args: string[]; env: unknown[]; volumeMounts: unknown[] }[];
} {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return JSON.parse(json).spec.jobTemplate.spec.template.spec;
}

test("with database-backups on, the job reaches OpenBao at the address in the values and reads the projected backup-sign token", async () => {
  const pod = podOf(render(await vpsRepository(true, copyFacts)));
  expect(pod.containers[0]!.env).toContainEqual({
    name: "KORE_OPENBAO_ADDR",
    value: "http://openbao-active.openbao:8200",
  });
  expect(pod.containers[0]!.env).toContainEqual({
    name: "KORE_OPENBAO_TOKEN_PATH",
    value: "/var/run/secrets/openbao/token",
  });
  expect(pod.containers[0]!.args).toContain("[]");
  expect(pod.containers[0]!.volumeMounts).toEqual([
    {
      name: "openbao-token",
      mountPath: "/var/run/secrets/openbao",
      readOnly: true,
    },
  ]);
  expect(pod.volumes).toEqual([
    {
      name: "openbao-token",
      projected: {
        sources: [
          {
            serviceAccountToken: {
              audience: "openbao-backup-sign",
              expirationSeconds: 3600,
              path: "token",
            },
          },
        ],
      },
    },
  ]);
});

test("the backup-sign audience comes from the backupJobs.openbaoBackupSignAudience value", async () => {
  const repository = await vpsRepository(true, copyFacts);
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  const text = execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...withoutKoreJob(helmTemplateArgs(repository, component)),
      "--set-json",
      `backupJob=${JSON.stringify(job)}`,
      "--set-string",
      "backupJobs.openbaoBackupSignAudience=other-audience",
      "--show-only",
      "templates/backup-job.yaml",
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
  expect(podOf(text).volumes).toContainEqual({
    name: "openbao-token",
    projected: {
      sources: [
        {
          serviceAccountToken: {
            audience: "other-audience",
            expirationSeconds: 3600,
            path: "token",
          },
        },
      ],
    },
  });
});
