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
  readonly withheld: ReadonlySet<string>;
}

class TranscriptFault extends Error {}

class UnavailableFault extends Error {}

const UNAVAILABLE_CODES = new Set(["EACCES", "ENOENT"]);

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
      `The secret scan cannot read ${path} in one piece, because it is too large for a string. Pass --dir <transcripts> to a folder without it, then rerun harness hook retro-scan.`,
  ],
]);

function readFailure(
  path: string,
  error: unknown,
): TranscriptFault | UnavailableFault | undefined {
  const code = codeOf(error) ?? "";
  const fault = READ_FAULTS.get(code);
  if (fault === undefined) {
    return undefined;
  }
  const Fault = UNAVAILABLE_CODES.has(code)
    ? UnavailableFault
    : TranscriptFault;
  return new Fault(fault(path, error));
}

async function scanText(
  path: string,
  text: string,
  runner: Runner,
  root: string,
): Promise<SecretFinding[]> {
  const { secretLines, SecretScanError } = await import("../evidence/index.js");
  try {
    return await secretLines(path, text, runner, root);
  } catch (error) {
    if (error instanceof SecretScanError) {
      throw new TranscriptFault(error.message);
    }
    throw error;
  }
}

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
  const withheld = new Set<string>();
  const scanOf = async (id: string): Promise<void> => {
    const path = paths.get(id);
    if (path === undefined) {
      throw new TranscriptFault(
        `No transcript file for session ${id}, so its secret scan cannot read it. Pass --dir <transcripts> to name the folder that holds it, then rerun.`,
      );
    }
    const text = await fs.readFile(path).catch((error: unknown) => {
      throw readFailure(path, error) ?? error;
    });
    const lines = await scanText(path, text, runner, root);
    if (lines.length > 0) {
      withheld.add(id);
    }
    findings.push(...lines);
  };
  return {
    findings,
    faults,
    withheld,
    wrap: (sources) =>
      sources.map((source) => ({
        ...source,
        read: async () => {
          try {
            await scanOf(source.id);
          } catch (error) {
            if (error instanceof UnavailableFault) {
              withheld.add(source.id);
              faults.push(
                `The findings and the figures of session ${source.id} are missing, and the session is left out of the counts, because its transcript could not be read. ${error.message}`,
              );
              return {
                id: source.id,
                events: [],
                skipped: 0,
                unavailable: true as const,
              };
            }
            if (!(error instanceof TranscriptFault)) {
              throw error;
            }
            withheld.add(source.id);
            faults.push(
              `The secret scan of session ${source.id} failed, so its findings are missing and the session is still counted. ${error.message}`,
            );
          }
          return source.read();
        },
      })),
  };
}
