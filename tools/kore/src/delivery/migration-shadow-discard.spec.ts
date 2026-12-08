import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  shadowMigration,
  type ShadowCloneSource,
  type ShadowMigrationInputs,
} from "./migration-shadow.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));

const liveDatabase = "app_orders";
const cloneUrl = "postgres://shadow-clone-placeholder/app_orders";
const environment = { features: { "shadow-migration": true } };

function source(): ShadowCloneSource & { discard: ReturnType<typeof vi.fn> } {
  return {
    sizeOf: vi.fn().mockResolvedValue(1024),
    clone: vi.fn().mockResolvedValue({
      ok: true,
      clone: { database: liveDatabase, url: cloneUrl },
    }),
    discard: vi.fn().mockResolvedValue(undefined),
  };
}

function runner(failure: Error | undefined): Runner {
  const run = vi.fn<Runner["run"]>();
  if (failure === undefined) {
    run.mockResolvedValue({ stdout: "", stderr: "", code: 0 });
  } else {
    run.mockRejectedValue(failure);
  }
  return { run };
}

function inputs(
  overrides: Partial<ShadowMigrationInputs> = {},
): ShadowMigrationInputs {
  return {
    environment,
    database: liveDatabase,
    migrations: [{ path: "migrations/0007_add_index.sql", kind: "schema" }],
    ceilingBytes: 10 * 1024,
    source: source(),
    runner: runner(undefined),
    dir: "/work/orders",
    baseEnv: { PATH: "/usr/bin" },
    steps: {
      apply: "/eval/apply-migrations",
      previousSuite: "/eval/previous-suite",
      newSuite: "/eval/new-suite",
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
  vi.mocked(featureEnabled).mockReturnValue(true);
});

function rethrownMessage(run: Promise<unknown>): Promise<string> {
  return run.then(
    () => "resolved, so nothing was rethrown",
    (caught: unknown) =>
      caught instanceof Error ? caught.message : String(caught),
  );
}

test("an unexpected error whose discard also fails is rethrown with the scratch copy that stays named", async () => {
  const clones = source();
  clones.discard.mockRejectedValue(new Error("the scratch database is busy"));
  const message = await rethrownMessage(
    shadowMigration(
      inputs({ runner: runner(new Error("the runner broke")), source: clones }),
    ),
  );
  expect(message).toBe(
    `the runner broke; the clone of ${liveDatabase} could not be discarded (the scratch database is busy), so remove that scratch copy before the next sync`,
  );
});

test("a discard error that carries the clone URL is redacted from a passed outcome", async () => {
  const clones = source();
  clones.discard.mockRejectedValue(
    new Error(`could not drop ${cloneUrl} while it was in use`),
  );
  const outcome = await shadowMigration(inputs({ source: clones }));
  expect(JSON.stringify(outcome)).not.toContain(cloneUrl);
  expect(outcome).toMatchObject({
    outcome: "passed",
    message: expect.stringContaining(
      `the clone of ${liveDatabase} could not be discarded (could not drop <redacted> while it was in use)`,
    ),
  });
});

test("an unexpected error and a discard error that carry the clone URL are both redacted when rethrown", async () => {
  const clones = source();
  clones.discard.mockRejectedValue(new Error(`${cloneUrl} is busy`));
  const message = await rethrownMessage(
    shadowMigration(
      inputs({
        runner: runner(new Error(`connection to ${cloneUrl} was reset`)),
        source: clones,
      }),
    ),
  );
  expect(message).not.toContain(cloneUrl);
  expect(message).toContain("<redacted> is busy");
  expect(message).toContain("connection to <redacted> was reset");
});
