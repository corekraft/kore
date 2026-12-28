import type { Clock } from "./clock.js";
import type { FileSystem } from "./filesystem.js";
import type { HostLoad } from "./host-load.js";
import type { IdSource } from "./ids.js";
import type { Links } from "./links.js";
import type { ProcessTable } from "./process-table.js";
import type { Runner } from "./runner.js";

export type CommandTable = Readonly<
  Record<string, Readonly<Record<string, Pick<Command, "options">>>>
>;

export interface CliDeps {
  runner: Runner;
  clock: Clock;
  fs: FileSystem;
  root(): Promise<string>;
  reviewRoot?(): Promise<string>;
  ids: IdSource;
  random?: () => number;
  hostLoad?: HostLoad;
  links?: Links;
  processes?: ProcessTable;
  cpuMs?: () => number;
  bundleUrl?: string;
  env: Readonly<Record<string, string | undefined>>;
  platform?: NodeJS.Platform;
  cwd: string;
  commands?: CommandTable;
  stdin(): Promise<string>;
  stdout(text: string): void;
  stderr(text: string): void;
}

export interface CommandContext {
  json: boolean;
  options: Record<string, string | boolean>;
  lists?: Record<string, string[]>;
  operand?: string | undefined;
  more?: string[];
  deps: CliDeps;
}

export interface CommandExample {
  command: string;
  shows: string;
}

export interface CommandExit {
  code: number;
  meaning: string;
}

export interface CommandEffects {
  kind: "read-only" | "mutates";
  detail: string;
}

export interface CommandHelp {
  purpose: string;
  when: string;
  whenNot: string;
  flags: Record<string, string>;
  operand?: string;
  examples: CommandExample[];
  exits: CommandExit[];
  effects: CommandEffects;
  seeAlso: string[];
}

export interface Command {
  summary: string;
  options?: Record<string, "string" | "boolean" | "list">;
  operand?: string;
  moreOperands?: readonly string[];
  help: CommandHelp;
  run(context: CommandContext): Promise<number>;
}
