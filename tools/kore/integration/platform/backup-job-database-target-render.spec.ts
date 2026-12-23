import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import type { Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

const directory = "/var/run/kore-backup/credentials";
const shopTarget = {
  database: "shop-db",
  bucket: "kore-shop-backups",
  credentials: { secret: "shop-backup-write" },
  servicePath: {
    organization: "corekraft",
    suborganization: "platform",
    service: "shop",
  },
};

async function repositoryWith(
  databaseTargets?: (typeof shopTarget)[],
): Promise<Repository> {
  const repository = await vpsRepository(true, copyFacts);
  const backup = repository.environment.backup!;
  return {
    ...repository,
    environment: {
      ...repository.environment,
      backup:
        databaseTargets === undefined ? backup : { ...backup, databaseTargets },
    },
  };
}

function render(repository: Repository): string {
  const component = repository.catalog.components.find(
    ({ name }) => name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
      "--show-only",
      "templates/backup-job.yaml",
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function podOf(text: string) {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return JSON.parse(json).spec.jobTemplate.spec.template.spec;
}

test("a database with its own target gets its key from its own Secret as files, optional, so a missing Secret cannot stop the pod of the other databases", async () => {
  const pod = podOf(render(await repositoryWith([shopTarget])));
  expect(pod.volumes).toContainEqual({
    name: "credentials",
    projected: {
      sources: [
        {
          secret: {
            name: "shop-backup-write",
            items: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"].map(
              (key) => ({ key, path: `shop-db/${key}` }),
            ),
            optional: true,
          },
        },
      ],
    },
  });
  expect(pod.containers[0].volumeMounts).toContainEqual({
    name: "credentials",
    mountPath: directory,
    readOnly: true,
  });
});

test("the program gets the credentials directory, and the entry of the database names its bucket, its Secret and its path", async () => {
  const { args, env } = podOf(render(await repositoryWith([shopTarget])))
    .containers[0];
  expect(args.slice(-2)).toEqual(["--credentials-dir", directory]);
  const [leads, shop] = JSON.parse(args[args.indexOf("--databases") + 1]);
  expect(leads).not.toHaveProperty("bucket");
  expect(shop).toMatchObject({
    bucket: "kore-shop-backups",
    credentialSecret: "shop-backup-write",
    servicePath: shopTarget.servicePath,
  });
  expect(env).toContainEqual({
    name: "KORE_BACKUP_BUCKET",
    value: "kore-backup-test",
  });
});

test("with no database target the job has no credentials directory and no second Secret, and an empty list renders the same bytes", async () => {
  const without = render(await repositoryWith());
  expect(without).not.toContain("credentials");
  expect(render(await repositoryWith([]))).toBe(without);
});
