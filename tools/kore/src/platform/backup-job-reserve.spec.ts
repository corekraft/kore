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

const dailyBackupJob = {
  apiVersion: "batch/v1",
  kind: "CronJob",
  metadata: { name: "kore-backup-daily", namespace: "kore-backup" },
  spec: {
    schedule: "30 03 * * *",
    concurrencyPolicy: "Forbid",
    jobTemplate: {
      spec: {
        template: {
          spec: {
            containers: [
              {
                name: "backup",
                resources: {
                  requests: { cpu: "250m", memory: "384Mi" },
                  limits: { cpu: "250m", memory: "384Mi" },
                },
              },
            ],
          },
        },
      },
    },
  },
};

test("the platform reserve counts the daily backup pod by its CronJob name, at its own cpu and memory requests", () => {
  vi.mocked(cpuMillis).mockImplementation((text) =>
    text === "250m" ? 250 : undefined,
  );
  vi.mocked(memoryMiB).mockImplementation((text) =>
    text === "384Mi" ? 384 : undefined,
  );
  expect(podRequests([dailyBackupJob], 1)).toEqual({
    requests: { cpuMillis: 250, memoryMiB: 384 },
    missing: [],
  });
});
