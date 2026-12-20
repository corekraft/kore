import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, test } from "vitest";

const built = join(process.cwd(), "dist/src");

const programArgs = [
  "--environment",
  "local",
  "--namespace",
  "kore",
  "--cluster",
  "smoke",
  "--database",
  "app",
  "--recipient",
  "age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p",
  "--recipient",
  "age12mqechtl4xrs0mtl9ase7ayup36t8ad7f3ut85v7hgcnwm9f0p6sgg8hrx",
];

const backupEnv = {
  KORE_BACKUP_ENDPOINT: "http://127.0.0.1:9",
  KORE_BACKUP_BUCKET: "smoke",
  KORE_BACKUP_REGION: "us-east-1",
  KORE_BACKUP_PATH_STYLE: "true",
  KORE_BACKUP_KIND: "interim",
  AWS_ACCESS_KEY_ID: "smoke",
  AWS_SECRET_ACCESS_KEY: "smoke",
  PGHOST: "127.0.0.1",
  PGPORT: "9",
};

describe.runIf(process.env["KORE_CHECK_KORE_BACKUP_NO_MODULES"] === "1")(
  "the kore-backup entry starts without node_modules, as the image runs it",
  () => {
    let app: string;

    beforeAll(() => {
      assert.ok(
        existsSync(join(built, "cluster/backup-main.js")),
        "dist/src/cluster/backup-main.js is missing: run npm run build in tools/kore first",
      );
      app = mkdtempSync(join(tmpdir(), "kore-backup-no-modules-"));
      mkdirSync(join(app, "app"));
      cpSync(built, join(app, "app/dist/src"), { recursive: true });
      cpSync(
        join(process.cwd(), "package.json"),
        join(app, "app/package.json"),
      );
    }, 60_000);

    afterAll(() => {
      rmSync(app, { recursive: true, force: true });
    });

    test("the real backup entry runs its real command and reports an ordinary error, not a missing package", () => {
      const result = spawnSync(
        process.execPath,
        [join(app, "app/dist/src/cluster/backup-main.js"), ...programArgs],
        {
          encoding: "utf8",
          env: { PATH: process.env["PATH"] ?? "", ...backupEnv },
        },
      );
      assert.notEqual(result.status, 0);
      assert.doesNotMatch(
        result.stderr,
        /ERR_MODULE_NOT_FOUND|Cannot find package/,
      );
      assert.match(result.stderr, /^error: /m);
    });

    test("a Service record read where the yaml package is missing fails with an error that names the kore-backup image and the package, and no stack trace", () => {
      const module = pathToFileURL(
        join(app, "app/dist/src/config/yaml-record.js"),
      ).href;
      const script = `import(${JSON.stringify(module)}).then((m) => m.parseRecord("infra/services/shop.yaml", "a: 1")).catch((error) => { console.error(error.message); process.exit(3); });`;
      const result = spawnSync(
        process.execPath,
        ["--input-type=module", "-e", script],
        {
          encoding: "utf8",
          env: { PATH: process.env["PATH"] ?? "" },
        },
      );
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /package yaml/);
      assert.match(result.stderr, /kore-backup image/);
      assert.doesNotMatch(result.stderr, /\n\s+at /);
    });
  },
);
