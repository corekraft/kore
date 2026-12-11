import type { Terminal } from "../terminal/index.js";
import { inlineBriefOf, type InlineBrief } from "./panes-exec-argv.js";
import type { PaneRef } from "./panes-record.js";
import { briefPointer } from "./spawn-hc-brief.js";

export type WriteBrief = (name: string, brief: string) => Promise<string>;

export interface BriefKeeper {
  keep(pane: PaneRef): Promise<PaneRef>;
}

function causeOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function keepBrief(
  pane: PaneRef,
  inline: InlineBrief,
  writeBrief: WriteBrief,
): Promise<PaneRef> {
  try {
    const path = await writeBrief(inline.name, inline.brief);
    return {
      ...pane,
      launch: { argv: [...inline.argv.slice(0, -1), briefPointer(path)] },
    };
  } catch (error) {
    return {
      ...pane,
      launch: {
        manual: `its brief could not be written to its brief file, so restart cannot start it with its brief: ${causeOf(error)}. Start the pane by hand, and make .kore/brief writable before the next stop.`,
      },
    };
  }
}

export function briefKeeper(
  listed: readonly Terminal[],
  writeBrief: WriteBrief | undefined,
): BriefKeeper {
  const inline = new Map<string, InlineBrief>();
  for (const terminal of listed) {
    const found = inlineBriefOf(terminal.argv);
    if (found !== undefined) {
      inline.set(terminal.id, found);
    }
  }
  return {
    keep: async (pane) => {
      const found = inline.get(pane.terminal);
      return found === undefined || writeBrief === undefined
        ? pane
        : keepBrief(pane, found, writeBrief);
    },
  };
}
