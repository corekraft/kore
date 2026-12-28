import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

const templateImages = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/o/fe",
    digest: `sha256:${"1".repeat(64)}`,
  },
  "kotlin-bff": {
    image: "ghcr.io/o/bff",
    digest: `sha256:${"2".repeat(64)}`,
  },
});

async function delivery(
  environment: string,
  ...set: string[]
): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set",
    `revision=${"c".repeat(40)}`,
    "--set",
    `environment=${environment}`,
    "--set-json",
    `templateImages=${templateImages}`,
    ...set,
  ]);
  return stdout;
}

const recordsOn = [
  "--set",
  "serviceRecords=true",
  "--set-string",
  "environmentRecordsPath=infra/environments/local/records",
];

test("with environmentRecordsPath, the ApplicationSet also reads the environment's records folder as a second folder", async () => {
  const out = await delivery(
    "local",
    "--set",
    "serviceRecords=true",
    ...recordsOn.slice(2),
  );
  expect(out).toContain(`- path: "infra/environments/local/records/*.yaml"`);
});

test("with environmentRecordsPath, the records Application also reads the environment's records folder, so its records are applied", async () => {
  const out = await delivery("local", ...recordsOn);
  expect(out).toContain("name: environment-service-records");
  expect(out).toContain(`path: "infra/environments/local/records"`);
});

const environmentRecordsApplication = (out: string): string =>
  out
    .split("\n---\n")
    .find((doc) => doc.includes("name: environment-service-records")) ?? "";

test("with environmentRecordsPath and flagServiceDelivery off, the records Application excludes flag-service.yaml, so the held record is not applied", async () => {
  const app = environmentRecordsApplication(await delivery("local", ...recordsOn));
  expect(app).toContain("name: environment-service-records");
  expect(app).toMatch(/exclude: "[^"]*flag-service\.yaml/);
});

test("with environmentRecordsPath and flagServiceDelivery on, the records Application does not exclude flag-service.yaml", async () => {
  const app = environmentRecordsApplication(
    await delivery("local", ...recordsOn, "--set", "flagServiceDelivery=true"),
  );
  expect(app).toContain("name: environment-service-records");
  expect(app).not.toContain("flag-service.yaml");
});

test("without environmentRecordsPath, the render reads no records folder of an environment, so it is unchanged", async () => {
  const out = await delivery("local", "--set", "serviceRecords=true");
  expect(out).not.toContain("/records");
  expect(out).not.toContain("environment-service-records");
});

test("for prod, the chart refuses environmentRecordsPath, so no Application for prod comes from the records folder", async () => {
  await expect(
    delivery("prod", "--set", "serviceRecords=true", ...recordsOn.slice(2)),
  ).rejects.toThrow(
    "environmentRecordsPath is refused for prod: prod reads only infra/services. Remove environmentRecordsPath, or render local or nonprod.",
  );
});

test("the render for prod without environmentRecordsPath has no records folder Application", async () => {
  const out = await delivery("prod", "--set", "serviceRecords=true");
  expect(out).not.toContain("/records");
  expect(out).not.toContain("environment-service-records");
});

test("with suborgTenancy, the chart refuses environmentRecordsPath, since suborg records come from each suborg's folder", async () => {
  await expect(
    delivery(
      "local",
      "--set",
      "serviceRecords=true",
      "--set",
      "suborgTenancy=true",
      ...recordsOn.slice(2),
    ),
  ).rejects.toThrow("environmentRecordsPath needs suborgTenancy off");
});

test("without serviceRecords, the chart refuses environmentRecordsPath, since the records Application applies nothing", async () => {
  await expect(delivery("local", ...recordsOn.slice(2))).rejects.toThrow(
    "environmentRecordsPath needs serviceRecords",
  );
});
