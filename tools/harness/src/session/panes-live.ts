import type { Terminal } from "../terminal/index.js";
import type { BriefKeeper } from "./panes-brief.js";
import { labelsOf, launchOf } from "./panes-launch.js";
import type { PaneRef } from "./panes-record.js";

const SESSION_LABEL = "kore-session";

function paneOf(terminal: Terminal): PaneRef | undefined {
  const name = terminal.labels[SESSION_LABEL];
  if (terminal.state !== "live" || name === undefined) {
    return undefined;
  }
  return {
    terminal: terminal.id,
    name,
    cwd: terminal.cwd,
    labels: labelsOf(terminal.labels),
    ...(terminal.parent === undefined ? {} : { parent: terminal.parent }),
    launch: launchOf(terminal.argv),
  };
}

export function panesOf(listed: Terminal[], briefs: BriefKeeper): PaneRef[] {
  return listed.flatMap((terminal) => {
    const pane = paneOf(terminal);
    if (pane !== undefined) {
      briefs.note(terminal);
    }
    return pane === undefined ? [] : [pane];
  });
}
