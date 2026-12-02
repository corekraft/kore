import type { EventFilter, TerminalEvent } from "./port.js";

export function keeps(
  event: TerminalEvent,
  labelsOf: Readonly<Record<string, string>> | undefined,
  filter: EventFilter,
): boolean {
  const onTerminal =
    filter.terminal === undefined || filter.terminal === event.terminal;
  return (
    onTerminal &&
    Object.entries(filter.labels ?? {}).every(
      ([key, value]) => labelsOf?.[key] === value,
    )
  );
}
