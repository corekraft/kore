import type { Clock } from "./clock.js";
import type { FileSystem } from "./filesystem.js";
import type { HostLoad } from "./host-load.js";
import type { IdSource } from "./ids.js";
import type { Links } from "./links.js";
import type { Runner } from "./runner.js";

/** The harness's commands by domain and name; a domain's only command is under "". Only what a check reads is kept. */
export type CommandTable = Readonly<
  Record<string, Readonly<Record<string, Pick<Command, "options">>>>
>;

/** Everything a command may touch; real adapters in main.ts, fakes in specs. */
export interface CliDeps {
  runner: Runner;
  clock: Clock;
  fs: FileSystem;
  /**
   * Absolute path of the repository root, never the working directory.
   * Resolved on first use, so commands that need no root (--help) never fail
   * outside a repository; rejects with a named error when it cannot be found.
   */
  root(): Promise<string>;
  ids: IdSource;
  /** A uniform draw in [0, 1) for sampling a launch; absent in fakes that sample nothing, so nothing is sampled. */
  random?: () => number;
  /** The host load average; absent in fakes that no load check reads. */
  hostLoad?: HostLoad;
  /** Resolves links to real locations; absent in fakes that resolve none, so a command that needs one fails closed. */
  links?: Links;
  /**
   * The CPU milliseconds this process, or one served request, has used so far. A cold run reads
   * its whole life, start-up included; a served request reads its own work. Absent in fakes, which
   * measure none, so a hook run records no CPU (#2354).
   */
  cpuMs?: () => number;
  /**
   * `import.meta.url` of the running bundle. A command that must not be steered by the
   * environment finds the checkout from it instead of from KORE_ROOT or CLAUDE_PROJECT_DIR.
   */
  bundleUrl?: string;
  env: Readonly<Record<string, string | undefined>>;
  /** The host's operating system; absent in fakes, which stand for macOS. */
  platform?: NodeJS.Platform;
  /** The process working directory (a worktree's own checkout, not the repository root). */
  cwd: string;
  /**
   * The harness's own command table, which the knowledge check resolves the commands a document names
   * against. main.ts and the test harness supply it; a fake that checks no document leaves it out.
   */
  commands?: CommandTable;
  /** Reads all of standard input as text. */
  stdin(): Promise<string>;
  stdout(text: string): void;
  stderr(text: string): void;
}

export interface CommandContext {
  json: boolean;
  /** Parsed flags, as the command declared them in `options`. */
  options: Record<string, string | boolean>;
  /**
   * Repeatable flags, as the command declared them as "list": every value given, in
   * order. Present only when the command was given at least one such flag.
   */
  lists?: Record<string, string[]>;
  /** The one positional argument, for a command that declares an `operand`. */
  operand?: string | undefined;
  deps: CliDeps;
}

/** One worked example: a full command line, and what its output shows. */
export interface CommandExample {
  /** A full command line, starting `harness <domain> <command>`. */
  command: string;
  /** What the example's output shows, in one line. */
  shows: string;
}

/** One exit code the command returns, and what it means. */
export interface CommandExit {
  code: number;
  meaning: string;
}

/** What running the command changes: `read-only` or `mutates`, with a line that says what. */
export interface CommandEffects {
  kind: "read-only" | "mutates";
  detail: string;
}

/**
 * A command's help, read by `--help` at three levels (plan 17). The registry specs fail a
 * declared flag with no description, an example that names an undeclared flag, and so on.
 */
export interface CommandHelp {
  /** What the command does, in a sentence or two. */
  purpose: string;
  /** When to run it. */
  when: string;
  /** When not to run it, and what to run instead. */
  whenNot: string;
  /** A description for every declared flag, keyed by the flag's name without `--`. */
  flags: Record<string, string>;
  /** A description for the operand; present exactly when the command declares one. */
  operand?: string;
  examples: CommandExample[];
  exits: CommandExit[];
  effects: CommandEffects;
  /** Related commands, each as `<domain> <command>`; a domain's only command is named by the domain alone. */
  seeAlso: string[];
}

export interface Command {
  summary: string;
  /**
   * Flags beyond the global --json and --help. A "string" flag takes a value; a "list"
   * flag takes a value and may be repeated, and each value is kept in order in `lists`.
   */
  options?: Record<string, "string" | "boolean" | "list">;
  /** Names the one positional argument the command takes, such as "name". */
  operand?: string;
  /** The command's help record, read by `--help`; every command carries one. */
  help: CommandHelp;
  run(context: CommandContext): Promise<number>;
}
