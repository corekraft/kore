import { serializeCanaryRecord, type CanaryRecord } from "./canary-record.js";

export interface CanaryLogEntry {
  name: string;
  mode: number;
}

export interface CanaryLogFileSystem {
  appendLine(directory: string, name: string, line: string): Promise<void>;
  list(directory: string): Promise<CanaryLogEntry[]>;
  setMode(directory: string, name: string, mode: number): Promise<void>;
}

export interface CanaryLogClock {
  now(): Date;
}

export interface CanaryLogWriterOptions {
  directory: string;
  fileSystem: CanaryLogFileSystem;
  clock: CanaryLogClock;
}

export interface CanaryLogWriter {
  write(record: CanaryRecord): Promise<void>;
}

const READ_ONLY_MODE = 0o444;
const OWNER_WRITE_BIT = 0o200;
const dayFileName = /^\d{4}-\d{2}-\d{2}$/;

const utcDayOf = (instant: Date): string => instant.toISOString().slice(0, 10);

const isWritable = (entry: CanaryLogEntry): boolean =>
  (entry.mode & OWNER_WRITE_BIT) !== 0;

function newestDay(dayFiles: readonly CanaryLogEntry[]): string | undefined {
  return dayFiles
    .map((entry) => entry.name)
    .sort()
    .at(-1);
}

export function createCanaryLogWriter(
  options: CanaryLogWriterOptions,
): CanaryLogWriter {
  const { directory, fileSystem, clock } = options;
  return {
    async write(record) {
      const day = record.minute.slice(0, 10);
      const today = utcDayOf(clock.now());
      if (day > today) {
        throw new Error(
          `canary log: day ${day} is after today ${today}; check the writer's clock. The record is refused and no file changed`,
        );
      }
      const dayFiles = (await fileSystem.list(directory)).filter((entry) =>
        dayFileName.test(entry.name),
      );
      const newest = newestDay(dayFiles);
      const existing = dayFiles.find((entry) => entry.name === day);
      if (existing !== undefined && !isWritable(existing)) {
        throw new Error(
          `canary log: day ${day} is closed because its file ${directory}/${day} is read-only. The record is refused and the file is unchanged; a closed day is never rewritten, so check that file's mode`,
        );
      }
      if (newest !== undefined && day < newest) {
        throw new Error(
          `canary log: day ${day} is closed because the newer day file ${directory}/${newest} exists. The record is refused and no file changed; check the writer's clock and that newer file's date`,
        );
      }
      await fileSystem.appendLine(
        directory,
        day,
        serializeCanaryRecord(record),
      );
      for (const entry of dayFiles) {
        if (entry.name < day && isWritable(entry)) {
          await fileSystem.setMode(directory, entry.name, READ_ONLY_MODE);
        }
      }
    },
  };
}
