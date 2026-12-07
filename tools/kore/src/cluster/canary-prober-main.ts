import { appendFile, chmod, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  createCanaryLogWriter,
  type CanaryLogClock,
  type CanaryLogFileSystem,
} from "./canary-log.js";
import {
  runCanaryProbe,
  type CanaryProbeClock,
  type CanaryProbeFetch,
} from "./canary-probe.js";

export interface CanaryProberInput {
  env: NodeJS.ProcessEnv;
  fetch: CanaryProbeFetch;
  clock: CanaryProbeClock & CanaryLogClock;
  fileSystem: CanaryLogFileSystem;
}

const PAGE_TIMEOUT_MS = 5_000;

function requiredVariable(
  env: NodeJS.ProcessEnv,
  name: string,
  meaning: string,
): string {
  const value = env[name];
  if (value === undefined || value.length === 0) {
    throw new Error(
      `${name} is required: set it to ${meaning} in the CronJob's environment`,
    );
  }
  return value;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isFileSystemError(error: unknown): boolean {
  return (
    error instanceof Error &&
    typeof (error as NodeJS.ErrnoException).code === "string"
  );
}

async function runOnce(input: CanaryProberInput): Promise<void> {
  const baseUrl = requiredVariable(
    input.env,
    "CANARY_BASE_URL",
    "the Service page URL that each probe calls, for example http://service-page.kore.internal",
  );
  const directory = requiredVariable(
    input.env,
    "CANARY_LOG_DIR",
    "the directory of the daily prober log files, for example /var/lib/canary/logs",
  );
  const record = await runCanaryProbe({
    baseUrl,
    fetch: input.fetch,
    clock: input.clock,
    timeoutMs: PAGE_TIMEOUT_MS,
  });
  try {
    await createCanaryLogWriter({
      directory,
      fileSystem: input.fileSystem,
      clock: input.clock,
    }).write(record);
  } catch (error) {
    if (!isFileSystemError(error)) {
      throw error;
    }
    throw new Error(
      `canary prober cannot write its record under ${directory}: ${errorMessage(error)}. Check that a volume is mounted at CANARY_LOG_DIR and that the job's user can write to it`,
    );
  }
}

export async function runCanaryProber(
  input: CanaryProberInput,
  output: Pick<Console, "error">,
): Promise<number> {
  try {
    await runOnce(input);
    return 0;
  } catch (error) {
    output.error(`error: ${errorMessage(error)}`);
    return 1;
  }
}

export const nodeCanaryLogFileSystem: CanaryLogFileSystem = {
  async appendLine(directory, name, line) {
    await appendFile(join(directory, name), `${line}\n`);
  },
  async list(directory) {
    const names = await readdir(directory);
    return await Promise.all(
      names.map(async (name) => ({
        name,
        mode: (await stat(join(directory, name))).mode,
      })),
    );
  },
  async setMode(directory, name, mode) {
    await chmod(join(directory, name), mode);
  },
};

if (import.meta.url === `file://${process.argv[1]}`) {
  runCanaryProber(
    {
      env: process.env,
      fetch,
      clock: { now: () => new Date() },
      fileSystem: nodeCanaryLogFileSystem,
    },
    console,
  )
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      console.error(`error: ${errorMessage(error)}`);
      process.exitCode = 1;
    });
}
