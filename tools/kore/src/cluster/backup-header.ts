const SOURCE_VERSION = /^-- Dumped from database version (\d+)(?:\.\d+)*/m;
const TOOL_VERSION = /^-- Dumped by pg_dump version (\d+(?:\.\d+)*)/m;

export interface DumpHeader {
  postgresMajor: number;
  dumpVersion: string;
}

export function parseDumpHeader(dump: string): DumpHeader {
  const source = SOURCE_VERSION.exec(dump);
  if (!source) {
    throw new Error(
      "the pg_dump output has no 'Dumped from database version' line, so its PostgreSQL major is unknown; the backup is not written",
    );
  }
  const tool = TOOL_VERSION.exec(dump);
  if (!tool) {
    throw new Error(
      "the pg_dump output has no 'Dumped by pg_dump version' line; the backup is not written",
    );
  }
  return { postgresMajor: Number(source[1]), dumpVersion: tool[1] ?? "" };
}
