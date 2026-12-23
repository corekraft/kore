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
      throw new Error(
        `No transcript file for session ${id}, so its secret scan cannot read it. Pass --dir <transcripts> to name the folder that holds it, then rerun.`,
      );
    }
    const { secretLines } = await import("../evidence/index.js");
    const text = await fs.readFile(path);
    findings.push(...(await secretLines(path, text, runner, root)));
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
            const reason =
              error instanceof Error ? error.message : String(error);
            faults.push(
              `The secret scan of session ${source.id} failed, so its findings are missing and the session is still counted: ${reason}`,
            );
          }
          return source.read();
        },
      })),
  };
}
