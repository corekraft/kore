export type Status = "idle" | "working" | "done" | "blocked" | "error";

export interface Terminal {
  id: string;
  name?: string;
  parent?: string;
  state: "live" | "finished";
  status?: Status;
  turn?: number;
  exitCode?: number;
  labels: Record<string, string>;
  cwd: string;
  argv?: string[];
  createdMs?: number;
}

export type TerminalErrorKind =
  | "not-found"
  | "not-live"
  | "still-live"
  | "name-taken"
  | "status-mismatch"
  | "timeout"
  | "woke"
  | "invalid-spec"
  | "unavailable";

export interface TerminalError {
  error: { kind: TerminalErrorKind; message: string; hint?: string };
}

export interface RunSpec {
  argv: readonly string[];
  name?: string;
  cwd: string;
  labels?: Record<string, string>;
  env?: Record<string, string>;
  parent?: string;
  outliveParent?: boolean;
  notify?: boolean;
  rm?: boolean;
}

export interface Started {
  id: string;
}

export interface Done {
  id: string;
}

export interface Sent {
  id: string;
}

export interface Output {
  text: string;
}

export interface SendOptions {
  ifStatus?: "idle" | "working";
}

export type WaitTarget =
  { terminal: string } | { children: "any" | "all"; of: string };

export interface Waited {
  finished: Terminal[];
}

export interface ListFilter {
  labels?: Record<string, string>;
  childrenOf?: string;
  withoutLabels?: boolean;
}

export interface EventFilter {
  terminal?: string;
  labels?: Record<string, string>;
}

export interface TerminalEvent {
  kind: "started" | "labelled" | "changed" | "finished" | "removed";
  terminal: string;
}

export interface TerminalNotice {
  notice: string;
}

export interface Terminals {
  self(): string | undefined;
  run(spec: RunSpec): Promise<Started | TerminalError>;
  get(id: string): Promise<Terminal | TerminalError>;
  list(filter?: ListFilter): Promise<Terminal[] | TerminalError>;
  read(id: string, lines: number): Promise<Output | TerminalError>;
  send(
    id: string,
    text: string,
    opts?: SendOptions,
  ): Promise<Sent | TerminalError>;
  wait(target: WaitTarget, timeoutMs: number): Promise<Waited | TerminalError>;
  interrupt(id: string): Promise<Done | TerminalError>;
  kill(id: string): Promise<Done | TerminalError>;
  remove(id: string): Promise<Done | TerminalError>;
  label(
    id: string,
    labels: Record<string, string>,
  ): Promise<Done | TerminalError>;
  events(filter?: EventFilter): AsyncIterable<TerminalEvent | TerminalNotice>;
}

export function terminalError(
  kind: TerminalErrorKind,
  message: string,
  hint?: string,
): TerminalError {
  return {
    error: hint === undefined ? { kind, message } : { kind, message, hint },
  };
}
