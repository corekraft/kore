import {
  terminalError,
  type Status,
  type Terminal,
  type TerminalError,
} from "./port.js";

export interface Model {
  id: string;
  name?: string;
  parent?: string;
  state: "live" | "finished";
  status?: Status;
  exitCode?: number;
  labels: Record<string, string>;
  cwd: string;
  argv: string[];
  outliveParent: boolean;
  output: string;
  sent: string[];
}

export function viewOf(model: Model): Terminal {
  return {
    id: model.id,
    state: model.state,
    labels: { ...model.labels },
    cwd: model.cwd,
    argv: [...model.argv],
    ...(model.name === undefined ? {} : { name: model.name }),
    ...(model.parent === undefined ? {} : { parent: model.parent }),
    ...(model.status === undefined ? {} : { status: model.status }),
    ...(model.exitCode === undefined ? {} : { exitCode: model.exitCode }),
  };
}

export function notFound(id: string): TerminalError {
  return terminalError(
    "not-found",
    `no terminal ${id}`,
    "check the id with list()",
  );
}

export function notLive(id: string, hint: string): TerminalError {
  return terminalError("not-live", `terminal ${id} has finished`, hint);
}
