import type { FileSystem, Runner } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";
import { SECRET_OUTPUT_FLAG } from "./guard-secrets.js";
import type { SessionSource } from "./retro-scan.js";

export interface SecretFinding {
  file: string;
  line: number | null;
  detector: string;
}

export interface TranscriptSecrets {
  wrap(sources: readonly SessionSource[]): SessionSource[];
  readonly findings: SecretFinding[];
  readonly faults: string[];
}

class TranscriptFault extends Error {}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const codeOf = (error: unknown): string | undefined =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  typeof error.code === "string"
    ? error.code
    : undefined;

const READ_FAULTS = new Map<string, (path: string, error: unknown) => string>([
  [
    "EACCES",
    (path, error) =>
      `Make ${path} readable, then rerun harness hook retro-scan. Cause: ${messageOf(error)}`,
  ],
  [
    "ENOENT",
    (path) =>
      `The transcript ${path} was listed but is gone. Rerun harness hook retro-scan, which lists the transcripts again.`,
  ],
  [
    "ERR_STRING_TOO_LONG",
    (path) =>
      `The secret scan cannot read ${path} in one piece, because it is too large for a string. Pass --dir <transcripts> to a folder without it, or set secret-output-check off in the local overlay, then rerun harness hook retro-scan.`,
  ],
]);

export async function transcriptSecrets(
  fs: FileSystem,
  runner: Runner,
  root: string,
  paths: ReadonlyMap<string, string>,
): Promise<TranscriptSecrets | undefined> {
  if (!(await localFlagOn(fs, root, SECRET_OUTPUT_FLAG))) {
    return undefined;
  }
  const findings: SecretFinding[] = [];
  const faults: string[] = [];
  const scanOf = async (id: string): Promise<void> => {
    const path = paths.get(id);
    if (path === undefined) {
      throw new TranscriptFault(
        `No transcript file for session ${id}, so its secret scan cannot read it. Pass --dir <transcripts> to name the folder that holds it, then rerun.`,
      );
    }
    const text = await fs.readFile(path).catch((error: unknown) => {
      const fault = READ_FAULTS.get(codeOf(error) ?? "");
      if (fault === undefined) {
        throw error;
      }
      throw new TranscriptFault(fault(path, error));
    });
    const { secretLines, SecretScanError } =
      await import("../evidence/index.js");
    try {
      findings.push(...(await secretLines(path, text, runner, root)));
    } catch (error) {
      if (error instanceof SecretScanError) {
        throw new TranscriptFault(error.message);
      }
      throw error;
    }
  };
  return {
    findings,
    faults,
    wrap: (sources) =>
      sources.map((source) => ({
        ...source,
        read: async () => {
          try {
            await scanOf(source.id);
          } catch (error) {
            if (!(error instanceof TranscriptFault)) {
              throw error;
            }
            faults.push(
              `The secret scan of session ${source.id} failed, so its findings are missing and the session is still counted. ${error.message}`,
            );
          }
          return source.read();
        },
      })),
  };
}
