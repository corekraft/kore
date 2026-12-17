import { withAppendLock } from "./append-lock.js";
import type { Ledger, RecordResult } from "./ledger.js";
import {
  SCHEMA_VERSION,
  parseEvent,
  type EventInput,
  type LedgerEvent,
} from "./schema.js";

const STAGE_CHANGED = "flag.stage-changed";
const CHANGE_ROW = /^[\w.:/#@-]{1,100}$/;

export async function recordStageChanged(
  ledger: Ledger,
  changeRow: string,
): Promise<RecordResult> {
  if (!CHANGE_ROW.test(changeRow)) {
    return {
      ok: false,
      field: "label",
      message: `The flag.stage-changed event for change row "${changeRow}" is refused: a change row id is 1-100 letters, digits or . _ : / # @ -. Use the id that the flag service answers with.`,
    };
  }
  const id = `${STAGE_CHANGED}:${changeRow}`;
  return withAppendLock(
    ledger.fs,
    ledger.clock,
    ledger.path,
    async (): Promise<RecordResult> => {
      const { events } = await ledger.list({ kind: STAGE_CHANGED });
      const written = events.find((event) => event.id === id);
      if (written !== undefined) {
        return { ok: true, event: written };
      }
      const parsed = parseEvent(
        {
          source: "claude",
          kind: STAGE_CHANGED,
          occurredAt: ledger.clock.now().toISOString(),
          id,
          label: changeRow,
        },
        "input",
      );
      if (!parsed.ok) {
        return parsed;
      }
      const event: LedgerEvent = {
        ...(parsed.event as EventInput),
        schema: SCHEMA_VERSION,
        id,
        recordedAt: ledger.clock.now().toISOString(),
      };
      const text = JSON.stringify(event);
      await ledger.fs.appendFile(ledger.path, `${text}\n`);
      ledger.pin?.keep(text);
      return { ok: true, event };
    },
  );
}
