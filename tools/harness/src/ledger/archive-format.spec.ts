import { describe, expect, it } from "vitest";
import {
  ARCHIVED_KINDS,
  archiveDate,
  archiveName,
  cutoffMs,
  decodeEntry,
  encodeEntry,
  parseCutoff,
} from "./archive-format.js";

const LEDGER = ".kore/state/ledger.jsonl";

describe("archiveName names the archive of one cutoff beside the ledger", () => {
  it("puts the cutoff date in the file name of the archive", () => {
    expect(archiveName(LEDGER, "2026-11-26")).toBe(
      ".kore/state/ledger.archive-2026-11-26.jsonl.gz",
    );
  });
});

describe("archiveDate reads the cutoff from an archive's file name alone", () => {
  it("returns the cutoff of an archive of this ledger", () => {
    expect(archiveDate(LEDGER, "ledger.archive-2026-11-26.jsonl.gz")).toBe(
      "2026-11-26",
    );
  });

  it("ignores the pending, superseded and other ledgers' files", () => {
    for (const name of [
      "ledger.archive-2026-11-26.jsonl.gz.next",
      "ledger.archive-2026-11-26.jsonl.gz.superseded",
      "ledger.jsonl",
      "ledger.jsonl.next",
      "other.archive-2026-11-26.jsonl.gz",
    ]) {
      expect(archiveDate(LEDGER, name)).toBeUndefined();
    }
  });
});

describe("parseCutoff takes a calendar date and nothing else", () => {
  it("accepts a YYYY-MM-DD date", () => {
    expect(parseCutoff("2026-11-26")).toEqual({ ok: true, date: "2026-11-26" });
  });

  it("refuses a time of day, so the cutoff is always the start of a UTC day", () => {
    expect(parseCutoff("2026-11-26T00:00:00Z")).toEqual({
      ok: false,
      message:
        'Invalid cutoff "2026-11-26T00:00:00Z". Give a date such as 2026-11-26; events older than that day (UTC) are archived.',
    });
  });

  it("refuses a date that does not exist", () => {
    expect(parseCutoff("2026-02-30").ok).toBe(false);
  });

  it("refuses no cutoff at all, so the command never has a default", () => {
    expect(parseCutoff("").ok).toBe(false);
  });
});

describe("cutoffMs is the first instant of the cutoff day in UTC", () => {
  it("is midnight UTC of the given day", () => {
    expect(cutoffMs("2026-11-26")).toBe(Date.parse("2026-11-26T00:00:00.000Z"));
  });
});

describe("only tool events are archived", () => {
  it("names exactly tool.start and tool.end", () => {
    expect(ARCHIVED_KINDS).toEqual(["tool.start", "tool.end"]);
  });
});

describe("an archive entry keeps the stored line byte for byte", () => {
  const entry = {
    g: 7,
    kind: "tool.start" as const,
    occurredAt: "2026-11-01T10:00:00.000Z",
    line: '{"kind":"tool.start","note":"a \\"quoted\\" \\u00e9 value"}',
  };

  it("decodes back to the entry it encoded, with the line unchanged", () => {
    const decoded = decodeEntry(encodeEntry(entry));
    expect(decoded).toEqual(entry);
    expect(decoded?.line).toBe(entry.line);
  });

  it("writes four tab-separated fields, so the event line is read without parsing the entry", () => {
    expect(
      encodeEntry({
        g: 7,
        kind: "tool.start",
        occurredAt: "2026-11-01T10:00:00.000Z",
        line: '{"kind":"tool.start"}',
      }),
    ).toBe('7\ttool.start\t2026-11-01T10:00:00.000Z\t{"kind":"tool.start"}');
  });

  it("refuses a line that is not an archive entry", () => {
    expect(decodeEntry('{"kind":"tool.start"}')).toBeUndefined();
    expect(decodeEntry("not json")).toBeUndefined();
    expect(decodeEntry(encodeEntry({ ...entry, g: -1 }))).toBeUndefined();
    expect(
      decodeEntry(encodeEntry({ ...entry, kind: "not.a.kind" as never })),
    ).toBeUndefined();
  });
});
