import { expect, test } from "vitest";
import { podRequests } from "./platform-requests.js";

const container = (name: string, cpu?: string, memory?: string) => ({
  name,
  resources: {
    requests: {
      ...(cpu === undefined ? {} : { cpu }),
      ...(memory === undefined ? {} : { memory }),
    },
  },
});

const cronJob = (name: string, jobSpec: object) => ({
  apiVersion: "batch/v1",
  kind: "CronJob",
  metadata: { name },
  spec: {
    schedule: "0 3 * * *",
    jobTemplate: { spec: jobSpec },
  },
});

const jobTemplate = (containers: object[]) => ({
  template: { spec: { containers } },
});

test("podRequests counts a CronJob by its jobTemplate's parallelism, the same as a Job", () => {
  const rendered = [
    cronJob("backup", {
      parallelism: 2,
      ...jobTemplate([container("dump", "250m", "384Mi")]),
    }),
  ];
  expect(podRequests(rendered, 1).requests).toEqual({
    cpuMillis: 500,
    memoryMiB: 768,
  });
});

test("podRequests counts a CronJob with no parallelism as one pod", () => {
  const rendered = [
    cronJob("nightly", jobTemplate([container("dump", "250m", "384Mi")])),
  ];
  expect(podRequests(rendered, 1).requests).toEqual({
    cpuMillis: 250,
    memoryMiB: 384,
  });
});

test("podRequests names a CronJob container with no cpu request, as it names a Job's", () => {
  const rendered = [
    cronJob("backup", jobTemplate([container("dump", undefined, "384Mi")])),
  ];
  expect(podRequests(rendered, 1).missing).toEqual([
    "CronJob/backup container dump declares no cpu request",
  ]);
});

test("podRequests adds nothing for a platform with no CronJob, so its reserve does not change", () => {
  const deployment = {
    apiVersion: "apps/v1",
    kind: "Deployment",
    metadata: { name: "proxy" },
    spec: {
      replicas: 1,
      ...jobTemplate([container("proxy", "100m", "128Mi")]),
    },
  };
  const withoutCronJob = [
    deployment,
    { apiVersion: "v1", kind: "ConfigMap", metadata: { name: "settings" } },
    { apiVersion: "v1", kind: "Service", metadata: { name: "proxy" } },
  ];
  expect(podRequests(withoutCronJob, 1)).toEqual(podRequests([deployment], 1));
});
