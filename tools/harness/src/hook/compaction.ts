import type { CliDeps } from "../runtime/index.js";
import { recordEvent, type EventCall } from "./ledger-event.js";

export interface CompactCall extends EventCall {
  transcript_path?: unknown;
}

export function compactionsIn(transcript: string): number {
  let count = 0;
  for (const raw of transcript.split("\n")) {
    try {
      const event = JSON.parse(raw) as { isCompactSummary?: unknown } | null;
      if (event !== null && event.isCompactSummary === true) {
        count += 1;
      }
    } catch {}
  }
  return count;
}

export async function recordCompaction(
  deps: CliDeps,
  call: CompactCall,
): Promise<void> {
  const { session_id: session, transcript_path: path } = call;
  if (typeof session !== "string" || typeof path !== "string") {
    return;
  }
  let compaction: number;
  try {
    compaction = compactionsIn(await deps.fs.readFile(path));
  } catch {
    return;
  }
  if (compaction === 0) {
    return;
  }
  await recordEvent(deps, "session.compacted", call, undefined, {
    id: `compaction:${session}:${compaction}`,
    compaction,
  });
}
