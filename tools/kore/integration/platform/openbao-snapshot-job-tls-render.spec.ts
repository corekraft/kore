import { expect, test } from "vitest";
import type { Repository } from "../../src/config/index.js";
import {
  documentsOf,
  egress,
  flagOn,
  renderTemplate,
  snapshotJob,
  snapshotTemplate,
} from "./openbao-snapshot-job-support.js";

async function tlsOn(): Promise<Repository> {
  const repository = await flagOn();
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "openbao-listener-tls": true,
      },
    },
  };
}

test("with openbao-listener-tls off, the job mounts no OpenBao CA and reads OpenBao over http", async () => {
  const job = await snapshotJob();
  expect(job.volumes).not.toContainEqual(
    expect.objectContaining({ name: "openbao-ca" }),
  );
  expect(job.containers![0]!.env).toContainEqual({
    name: "KORE_OPENBAO_ADDR",
    value: "http://openbao-active.openbao:8200",
  });
});

test("with openbao-listener-tls on, the job mounts the CA ConfigMap's ca.crt read-only and reads OpenBao over https, trusting that CA file", async () => {
  const repository = await tlsOn();
  const [cronJob] = documentsOf(
    renderTemplate(repository, snapshotTemplate, egress),
  ).filter((document) => document.kind === "CronJob");
  const job = cronJob!.spec!.jobTemplate!.spec.template.spec;
  expect(job.volumes).toContainEqual({
    name: "openbao-ca",
    configMap: {
      name: "openbao-ca",
      items: [{ key: "ca.crt", path: "ca.crt" }],
    },
  });
  expect(job.containers![0]!.volumeMounts).toContainEqual({
    name: "openbao-ca",
    mountPath: "/var/run/secrets/openbao-ca",
    readOnly: true,
  });
  expect(job.containers![0]!.env).toEqual(
    expect.arrayContaining([
      {
        name: "KORE_OPENBAO_ADDR",
        value: "https://openbao-active.openbao:8200",
      },
      {
        name: "KORE_OPENBAO_CA_FILE",
        value: "/var/run/secrets/openbao-ca/ca.crt",
      },
    ]),
  );
});

test("with openbao-listener-tls on and no https address handed in, the render refuses and names the value", async () => {
  const repository = await tlsOn();
  expect(() =>
    renderTemplate(repository, snapshotTemplate, [
      ...egress,
      "--set-string",
      "backupJobs.openbaoTlsAddress=",
    ]),
  ).toThrow(/backupJobs\.openbaoTlsAddress must be set/);
});
