import type {
  SessionRecord,
  SessionRegistry,
  UnreadableRecord,
} from "./registry.js";

export interface TerminalRecords {
  record: SessionRecord | undefined;
  unreadable: UnreadableRecord[];
}

export async function recordsOfTerminal(
  registry: Pick<SessionRegistry, "all" | "named">,
  terminal: string,
  name?: string,
): Promise<TerminalRecords> {
  const listed = await (name === undefined
    ? registry.all()
    : registry.named(name));
  const named = listed.records.filter((record) => record.terminal === terminal);
  return {
    record: named.find((record) => record.closedAt === undefined) ?? named[0],
    unreadable: listed.unreadable.filter((file) => file.terminal === terminal),
  };
}
