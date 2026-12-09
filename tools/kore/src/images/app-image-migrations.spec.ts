import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyMigrationFile } from "../delivery/index.js";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
  type RunResult,
} from "../runtime/index.js";
import { checkAppMigrations } from "./app-image-migrations.js";

vi.mock("../delivery/index.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../delivery/index.js")>();
  return {
    ...actual,
    classifyMigrationFile: vi.fn(actual.classifyMigrationFile),
  };
});

const source = "/work/app";
const commit = "a".repeat(40);
const program = "git";

interface GitFake {
  cat?: Error;
  listed?: string[];
  files?: Record<string, string>;
}

function ok(stdout: string): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function gitRunner(fake: GitFake) {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    const verb = args[2];
    if (verb === "cat-file") {
      if (fake.cat) {
        throw fake.cat;
      }
      return ok("");
    }
    if (verb === "ls-tree") {
      return ok((fake.listed ?? []).map((path) => `${path}\0`).join(""));
    }
    const path = (args[3] ?? "").slice(commit.length + 1);
    return ok(fake.files?.[path] ?? "");
  });
  return { runner: { run } as Runner, run };
}

function callsOf(run: ReturnType<typeof gitRunner>["run"]): string[] {
  return run.mock.calls.map(([, args]) => args[2] ?? "");
}

beforeEach(() => {
  vi.mocked(classifyMigrationFile).mockReset();
  vi.mocked(classifyMigrationFile).mockImplementation((path) => ({
    path,
    class: "expand",
  }));
});

describe("checkAppMigrations refusals", () => {
  it("refuses a contract migration and names its file and reason", async () => {
    vi.mocked(classifyMigrationFile).mockImplementation((path) =>
      path === "migrations/V4__drop.sql"
        ? { path, class: "contract", reason: "DROP TABLE" }
        : { path, class: "expand" },
    );
    const { runner } = gitRunner({
      listed: ["migrations/V4__drop.sql", "migrations/V1__create.sql"],
      files: { "migrations/V4__drop.sql": "DROP TABLE x;\n" },
    });

    const failure = checkAppMigrations(runner, source, commit);

    await expect(failure).rejects.toThrow("migrations/V4__drop.sql");
    await expect(failure).rejects.toThrow("DROP TABLE");
  });

  it("rethrows a git timeout as the timeout error, not as a missing commit", async () => {
    const timeout = new CommandTimeoutError(
      program,
      ["cat-file"],
      { stdout: "", stderr: "", code: 1 },
      1000,
      false,
    );
    const { runner } = gitRunner({ cat: timeout });

    await expect(checkAppMigrations(runner, source, commit)).rejects.toBe(
      timeout,
    );
  });

  it("names the commit and says to fetch it when the checkout lacks it", async () => {
    const missing = new CommandError(program, ["cat-file"], {
      stdout: "",
      stderr: "fatal: Not a valid object name",
      code: 128,
    });
    const { runner, run } = gitRunner({ cat: missing });

    const failure = checkAppMigrations(runner, source, commit);

    await expect(failure).rejects.toThrow(commit);
    await expect(failure).rejects.toThrow("Fetch it into that checkout");
    expect(callsOf(run)).toEqual(["cat-file"]);
  });

  it.each([
    "bff/src/main/resources/db/migration/V1__create.sql",
    "bff/src/main/kotlin/db/migration/V1__create.kt",
    "bff/src/main/java/com/app/db/migration/V1__create.java",
  ])(
    "refuses a Flyway folder at %s even when the commit has no migrations file",
    async (path) => {
      const { runner, run } = gitRunner({ listed: [path] });

      await expect(checkAppMigrations(runner, source, commit)).rejects.toThrow(
        path,
      );
      expect(callsOf(run)).toEqual(["cat-file", "ls-tree"]);
    },
  );
});

describe("checkAppMigrations results", () => {
  it("returns no check and reads no file when the commit has no migrations", async () => {
    const { runner, run } = gitRunner({
      listed: ["bff/src/main/Application.kt"],
    });

    await expect(
      checkAppMigrations(runner, source, commit),
    ).resolves.toBeUndefined();
    expect(callsOf(run)).toEqual(["cat-file", "ls-tree"]);
  });

  it("checks a migration path with a non-ASCII character", async () => {
    const path = "migrations/V1__café.sql";
    const { runner } = gitRunner({
      listed: [path],
      files: { [path]: "CREATE TABLE x ();\n" },
    });

    await checkAppMigrations(runner, source, commit);

    expect(classifyMigrationFile).toHaveBeenCalledWith(
      path,
      "CREATE TABLE x ();\n",
    );
  });

  it("classifies files in path order, reading each at the commit and without trimming it", async () => {
    const text = "CREATE TABLE x ();\n";
    const { runner, run } = gitRunner({
      listed: ["migrations/V2__b.sql", "migrations/V1__a.sql"],
      files: { "migrations/V1__a.sql": text, "migrations/V2__b.sql": text },
    });

    const check = await checkAppMigrations(runner, source, commit);

    expect(check).toEqual({
      migrations: "expand-only",
      migrationFiles: [
        {
          path: "migrations/V1__a.sql",
          sha256:
            "1953caba40e23c93863da975ced2442c6c26542c99182bc78299e6a7f5703b1d",
        },
        {
          path: "migrations/V2__b.sql",
          sha256:
            "1953caba40e23c93863da975ced2442c6c26542c99182bc78299e6a7f5703b1d",
        },
      ],
    });
    expect(classifyMigrationFile).toHaveBeenNthCalledWith(
      1,
      "migrations/V1__a.sql",
      text,
    );
    expect(run.mock.calls.at(-1)?.[1][3]).toBe(
      `${commit}:migrations/V2__b.sql`,
    );
  });
});
