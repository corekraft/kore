import { basename, dirname, join } from "node:path";
import { KINDS, type Kind } from "./schema.js";

export const ARCHIVED_KINDS: readonly Kind[] = ["tool.start", "tool.end"];

export interface ArchiveEntry {
  readonly g: number;
  readonly kind: Kind;
  readonly occurredAt: string;
  readonly line: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type Cutoff =
  | { readonly ok: true; readonly date: string }
  | { readonly ok: false; readonly message: string };

export function parseCutoff(text: string): Cutoff {
  const valid =
    DATE.test(text) &&
    !Number.isNaN(Date.parse(`${text}T00:00:00.000Z`)) &&
    new Date(Date.parse(`${text}T00:00:00.000Z`))
      .toISOString()
      .startsWith(text);
  return valid
    ? { ok: true, date: text }
    : {
        ok: false,
        message: `Invalid cutoff "${text}". Give a date such as 2026-11-26; events older than that day (UTC) are archived.`,
      };
}

export function cutoffMs(date: string): number {
  return Date.parse(`${date}T00:00:00.000Z`);
}

function stemOf(ledgerPath: string): string {
  return basename(ledgerPath).replace(/\.jsonl$/, "");
}

export function archiveName(ledgerPath: string, date: string): string {
  return join(
    dirname(ledgerPath),
    `${stemOf(ledgerPath)}.archive-${date}.jsonl.gz`,
  );
}

export function archiveDate(
  ledgerPath: string,
  name: string,
): string | undefined {
  const prefix = `${stemOf(ledgerPath)}.archive-`;
  const suffix = ".jsonl.gz";
  if (!name.startsWith(prefix) || !name.endsWith(suffix)) {
    return undefined;
  }
  const date = name.slice(prefix.length, -suffix.length);
  return parseCutoff(date).ok ? date : undefined;
}

export function encodeEntry(entry: ArchiveEntry): string {
  return [entry.g, entry.kind, entry.occurredAt, entry.line].join("\t");
}

export function decodeEntry(text: string): ArchiveEntry | undefined {
  const first = text.indexOf("\t");
  const second = first === -1 ? -1 : text.indexOf("\t", first + 1);
  const third = second === -1 ? -1 : text.indexOf("\t", second + 1);
  if (third === -1) {
    return undefined;
  }
  const g = text.slice(0, first);
  const kind = text.slice(first + 1, second);
  const occurredAt = text.slice(second + 1, third);
  const line = text.slice(third + 1);
  return /^\d+$/.test(g) && KINDS.includes(kind as Kind)
    ? { g: Number(g), kind: kind as Kind, occurredAt, line }
    : undefined;
}
