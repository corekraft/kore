import { expect, test } from "vitest";
import {
  documentsOf,
  renderWatcherChart,
  withWatcherFlags,
} from "./backup-watcher-render-support.js";

interface Document {
  metadata: { name: string; namespace?: string };
}

const watcher = "kore-backup-watcher";

type Flags = [database: boolean, hook?: boolean];

async function expectBaseline(flags: Flags, baseline: Flags) {
  const render = async ([database, hook]: Flags) =>
    renderWatcherChart(await withWatcherFlags(database, hook));
  const text = await render(flags);
  expect(text).toEqual(await render(baseline));
  const docs = documentsOf<Document>(text);
  expect(docs.filter((d) => d.metadata.name.startsWith(watcher))).toEqual([]);
}

test("with both flags off, the render equals the render with backup-request-hook absent and no object is named for the watcher", () =>
  expectBaseline([false, false], [false]));

test("with backup-request-hook on and database-backups off, the render equals the render with both flags off and no object is named for the watcher", () =>
  expectBaseline([false, true], [false, false]));

test.each([
  ["watcherServiceAccount", "kore-backup-watcher", "database-backups is on"],
  ["freshnessNamespace", "kore-backup-freshness", "database-backups is on"],
  [
    "dailyCronJob",
    "kore-backup-daily",
    "database-backups and backup-request-hook are on",
  ],
  ["freshnessConfigMap", "kore-backup-freshness", "database-backups is on"],
])(
  "with both flags on and a blank backupJobs.%s, the render refuses, naming the value and its example %s",
  async (value, example, condition) => {
    const repository = await withWatcherFlags(true, true);
    expect(() =>
      renderWatcherChart(repository, [
        "--show-only",
        "templates/backup-watcher-rbac.yaml",
        "--set-string",
        `backupJobs.${value}=`,
      ]),
    ).toThrow(
      new RegExp(
        `backupJobs\\.${value} must be set in the platform-config values while ${condition}, for example ${example},`,
      ),
    );
  },
);
