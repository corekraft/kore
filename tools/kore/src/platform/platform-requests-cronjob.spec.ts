import { expect, test, vi } from "vitest";
import { cpuMillis, memoryMiB } from "../config/index.js";
import { podRequests } from "./platform-requests.js";

vi.mock("../config/index.js", () => ({
  cpuMillis: vi.fn(),
  memoryMiB: vi.fn(),
}));

vi.mock("./helm.js", () => ({
  envOption: vi.fn(),
  helmEnv: vi.fn(),
  helmTemplateArgs: vi.fn(),
  withAbsoluteChart: vi.fn(),
}));
vi.mock("./helm-values-input.js", () => ({
  helmValuesInput: vi.fn(),
}));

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
  vi.mocked(cpuMillis).mockReturnValue(300);
  vi.mocked(memoryMiB).mockReturnValue(400);
  const rendered = [
    cronJob("backup", {
      parallelism: 2,
      ...jobTemplate([container("dump", "250m", "384Mi")]),
    }),
  ];
  expect(podRequests(rendered, 1).requests).toEqual({
    cpuMillis: 600,
    memoryMiB: 800,
  });
  expect(cpuMillis).toHaveBeenCalledWith("250m");
  expect(memoryMiB).toHaveBeenCalledWith("384Mi");
});

test("podRequests counts a CronJob with no parallelism as one pod", () => {
  vi.mocked(cpuMillis).mockReturnValue(300);
  vi.mocked(memoryMiB).mockReturnValue(400);
  const rendered = [
    cronJob("nightly", jobTemplate([container("dump", "250m", "384Mi")])),
  ];
  expect(podRequests(rendered, 1).requests).toEqual({
    cpuMillis: 300,
    memoryMiB: 400,
  });
});

test("podRequests names a CronJob container with no cpu request, as it names a Job's", () => {
  vi.mocked(memoryMiB).mockReturnValue(400);
  const rendered = [
    cronJob("backup", jobTemplate([container("dump", undefined, "384Mi")])),
  ];
  expect(podRequests(rendered, 1)).toEqual({
    requests: { cpuMillis: 0, memoryMiB: 400 },
    missing: ["CronJob/backup container dump declares no cpu request"],
  });
  expect(cpuMillis).not.toHaveBeenCalled();
});

test("podRequests adds nothing for a platform with no CronJob, so its reserve does not change", () => {
  vi.mocked(cpuMillis).mockReturnValue(150);
  vi.mocked(memoryMiB).mockReturnValue(200);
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
  expect(podRequests(withoutCronJob, 1)).toEqual({
    requests: { cpuMillis: 150, memoryMiB: 200 },
    missing: [],
  });
  expect(cpuMillis).toHaveBeenCalledTimes(1);
});
