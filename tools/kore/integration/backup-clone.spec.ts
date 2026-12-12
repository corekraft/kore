import { expect, test } from "vitest";
import type { Repository } from "../src/config/index.js";
import {
  cloneDatabase,
  type CloneOptions,
} from "../src/cluster/backup-clone.js";
import type { Runner, RunOptions, RunResult } from "../src/runtime/index.js";

const DUMP = "CREATE TABLE orders (id int);\nINSERT INTO orders VALUES (1);\n";

interface Call {
  command: string;
  args: readonly string[];
  input: string | undefined;
}

function repository(): Repository {
  return {
    root: "/repo",
    environment: {
      name: "vps",
      provider: "managed",
      kubeContext: "kore-vps",
      features: { "database-backups": true },
    },
  } as unknown as Repository;
}

const options: CloneOptions = {
  namespace: "golden-path--vps",
  cluster: "pg-main",
  database: "app",
  ceilingBytes: 1_000_000,
};

function scriptedRunner(loadFails: boolean) {
  const calls: Call[] = [];
  const runner: Runner = {
    async run(command, args, run?: RunOptions): Promise<RunResult> {
      calls.push({ command, args, input: run?.input });
      const sql = args[args.indexOf("--command") + 1] ?? "";
      let stdout = "";
      if (args.includes("cluster.postgresql.cnpg.io")) {
        stdout = "pg-main pg-main-1\n";
      } else if (args.includes("pg_dump")) {
        stdout = DUMP;
      } else if (sql.includes("pg_database_size")) {
        stdout = "512";
      } else if (sql.includes("count(*) FROM pg_database")) {
        stdout = "0";
      } else if (args.includes("--file") && loadFails) {
        throw new Error("psql: ERROR: syntax error at or near orders");
      }
      return { stdout, stderr: "", code: 0 };
    },
  };
  return { runner, calls };
}

test("clones through a pipe: the primary's dump is piped into the scratch database, no file, no decrypt, and the scratch database is dropped", async () => {
  const { runner, calls } = scriptedRunner(false);

  const result = await cloneDatabase(repository(), runner, options);

  expect(result).toEqual({
    cloned: true,
    database: "app",
    scratch: "app_clone",
    sizeBytes: 512,
  });
  const load = calls.find((call) => call.args.includes("--file"));
  expect(load?.input).toBe(DUMP);
  expect(calls.every((call) => call.command === "kubectl")).toBe(true);
  expect(
    calls.some((call) =>
      call.args.some((arg) => arg === "age" || arg === "--decrypt"),
    ),
  ).toBe(false);
  const last = calls.at(-1);
  expect(last?.args.join(" ")).toContain('DROP DATABASE "app_clone"');
});

test("drops the scratch database when the load into it fails, and names the rerun", async () => {
  const { runner, calls } = scriptedRunner(true);

  await expect(cloneDatabase(repository(), runner, options)).rejects.toThrow(
    'the load into scratch database "app_clone" in pg-main failed',
  );
  expect(
    calls.some((call) =>
      call.args.join(" ").includes('DROP DATABASE "app_clone"'),
    ),
  ).toBe(true);
});
