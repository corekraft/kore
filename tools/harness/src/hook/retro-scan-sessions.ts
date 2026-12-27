import type { Transcript } from "./retro-transcript.js";

export interface SessionSource {
  id: string;
  first: string | null;
  last: string | null;
  read(): Promise<Transcript>;
}

export async function readSessions(
  included: readonly SessionSource[],
  add: (id: string, session: Transcript) => void,
): Promise<{ counted: SessionSource[]; skippedLines: number }> {
  const counted: SessionSource[] = [];
  let skippedLines = 0;
  for (const source of included) {
    const session = await source.read();
    if (session.unavailable) {
      continue;
    }
    counted.push(source);
    skippedLines += session.skipped;
    add(source.id, session);
  }
  return { counted, skippedLines };
}
