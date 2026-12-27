import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { dumpInterval } from "./backup-drill-check.js";

const BACKUP_JOB_TEMPLATE = new URL(
  "../../../../infra/charts/platform-config/templates/backup-job.yaml",
  import.meta.url,
);

test("the daily backup CronJob renders one run each day, so the loss window the drill states is the daily dump interval", () => {
  const template = readFileSync(BACKUP_JOB_TEMPLATE, "utf8");

  expect(dumpInterval).toBe("daily");
  expect(template).toContain(
    'schedule: "{{ index $schedule 1 }} {{ index $schedule 0 }} * * *"',
  );
});
