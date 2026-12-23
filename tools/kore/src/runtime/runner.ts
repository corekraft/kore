import { spawn } from "node:child_process";
import { killGroup, liveGroups } from "./live-groups.js";
import { Watchdog, type Signal } from "./watchdog.js";

export const redactionMarker = "<redacted>";

export interface RunOptions {
  cwd?: string;
  capture?: boolean;
  env?: NodeJS.ProcessEnv;
  stdin?: "inherit" | "ignore";
  input?: string;
  inputBytes?: Buffer;
  output?: "text" | "bytes";
  kubeconfig?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}
export interface RunResult {
  stdout: string;
  stdoutBytes?: Buffer;
  stderr: string;
  code: number;
}
export interface Runner {
  run(
    command: string,
    args: readonly string[],
    options?: RunOptions,
  ): Promise<RunResult>;
}

const alertSetting = /^(alerting|grafana\\\.ini\.smtp)=/;
const emailAddress = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

function keptCall(
  args: readonly string[],
  result: RunResult,
): { args: readonly string[]; result: RunResult } {
  const text: RunResult = {
    stdout: result.stdout,
    stderr: result.stderr,
    code: result.code,
  };
  if (!args.some((arg) => alertSetting.test(arg))) {
    return { args, result: text };
  }
  const mask = (value: string) => value.replace(emailAddress, redactionMarker);
  return {
    args: args.map((arg) =>
      alertSetting.test(arg)
        ? `${arg.slice(0, arg.indexOf("=") + 1)}${redactionMarker}`
        : arg,
    ),
    result: {
      stdout: mask(text.stdout),
      stderr: mask(text.stderr),
      code: text.code,
    },
  };
}

export class CommandError extends Error {
  public command: string;
  public args: readonly string[];
  public result: RunResult;

  constructor(command: string, args: readonly string[], result: RunResult) {
    const kept = keptCall(args, result);
    super(
      `${command} ${kept.args.join(" ")} failed (${kept.result.code}): ${kept.result.stderr.trim() || kept.result.stdout.trim()}`,
    );
    this.command = command;
    this.args = kept.args;
    this.result = kept.result;
  }
}

export class CommandTimeoutError extends CommandError {
  constructor(
    command: string,
    args: readonly string[],
    result: RunResult,
    public timeoutMs: number,
    public escalatedToKill: boolean,
  ) {
    super(command, args, result);
    this.name = "CommandTimeoutError";
    const output = this.result.stderr.trim() || this.result.stdout.trim();
    this.message =
      `${command} ${this.args.join(" ")} timed out after ${timeoutMs}ms; it hung rather than failed, ` +
      (escalatedToKill
        ? "did not exit on SIGTERM, and was killed with SIGKILL"
        : "and stopped on SIGTERM") +
      `. Check what it was waiting on, then rerun.` +
      (output ? ` Last output: ${output}` : "");
  }
}

export interface ProcessRunnerOptions {
  defaultTimeoutMs?: number;
  killGraceMs?: number;
  spawn?: typeof spawn;
  signalGroup?: (pid: number, signal: Signal) => void;
}

const feedKubeconfig = 'KUBECONFIG=<(cat) exec "$0" "$@"';

function unwrapped(
  error: unknown,
  command: string,
  args: readonly string[],
): unknown {
  if (!(error instanceof CommandError)) {
    return error;
  }
  if (error.result.code === 127 && /not found/i.test(error.result.stderr)) {
    return Object.assign(new Error(`spawn ${command} ENOENT`), {
      code: "ENOENT",
      errno: -2,
      syscall: `spawn ${command}`,
      path: command,
    });
  }
  return new CommandError(command, args, error.result);
}

function launch(
  runner: ProcessRunnerOptions,
  command: string,
  args: readonly string[],
  options: RunOptions,
) {
  const detached = options.capture !== false && options.stdin !== "inherit";
  const child = (runner.spawn ?? spawn)(command, [...args], {
    cwd: options.cwd,
    env: options.env ?? process.env,
    detached,
    stdio: [
      options.input === undefined && options.inputBytes === undefined
        ? (options.stdin ?? "ignore")
        : "pipe",
      options.capture === false ? "inherit" : "pipe",
      options.capture === false ? "inherit" : "pipe",
    ],
  });
  const pid = child.pid;
  const groupSignal = runner.signalGroup ?? killGroup;
  const send = (signal: Signal) =>
    detached && pid !== undefined
      ? groupSignal(pid, signal)
      : void child.kill(signal);
  if (detached && pid !== undefined) {
    liveGroups.add(pid);
    child.on("exit", () => liveGroups.delete(pid));
  }
  const chunks: { stdout: Buffer[]; stderr: Buffer[] } = {
    stdout: [],
    stderr: [],
  };
  child.stdout?.on("data", (chunk: Buffer) => {
    chunks.stdout.push(chunk);
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    chunks.stderr.push(chunk);
  });
  if (options.inputBytes !== undefined) {
    child.stdin?.end(options.inputBytes);
  } else if (options.input !== undefined) {
    child.stdin?.end(options.input);
  }
  const output = (): Omit<RunResult, "code"> => {
    const stderr = Buffer.concat(chunks.stderr).toString("utf8");
    if (options.output === "bytes") {
      return { stdout: "", stdoutBytes: Buffer.concat(chunks.stdout), stderr };
    }
    return { stdout: Buffer.concat(chunks.stdout).toString("utf8"), stderr };
  };
  return { child, send, output };
}

export class ProcessRunner implements Runner {
  constructor(private readonly options: ProcessRunnerOptions = {}) {}

  private async runWithKubeconfig(
    command: string,
    args: readonly string[],
    kubeconfig: string,
    rest: RunOptions,
  ): Promise<RunResult> {
    try {
      return await this.run("bash", ["-c", feedKubeconfig, command, ...args], {
        ...rest,
        input: kubeconfig,
      });
    } catch (error) {
      throw unwrapped(error, command, args);
    }
  }

  async run(
    command: string,
    args: readonly string[],
    options: RunOptions = {},
  ): Promise<RunResult> {
    if (
      options.kubeconfig !== undefined &&
      (options.input !== undefined || options.inputBytes !== undefined)
    ) {
      throw new Error("a kubeconfig and stdin input cannot be combined");
    }
    if (options.kubeconfig !== undefined) {
      const { kubeconfig, ...rest } = options;
      return await this.runWithKubeconfig(command, args, kubeconfig, rest);
    }
    return await this.execute(command, args, options);
  }

  private execute(
    command: string,
    args: readonly string[],
    options: RunOptions,
  ): Promise<RunResult> {
    return new Promise((resolve, reject) => {
      const { child, send, output } = launch(
        this.options,
        command,
        args,
        options,
      );
      const terminate = () => send("SIGTERM");
      const watchdog = new Watchdog({
        timeoutMs: options.timeoutMs ?? this.options.defaultTimeoutMs ?? 0,
        graceMs: this.options.killGraceMs ?? 5000,
        send,
        settled: () => {
          child.stdout?.destroy();
          child.stderr?.destroy();
          options.signal?.removeEventListener("abort", terminate);
          reject(
            new CommandTimeoutError(
              command,
              args,
              { ...output(), code: 1 },
              watchdog.timeoutMs,
              watchdog.escalated(),
            ),
          );
        },
      });
      if (options.signal?.aborted) {
        terminate();
      } else {
        options.signal?.addEventListener("abort", terminate, { once: true });
      }
      child.on("error", (error) => {
        watchdog.clear();
        reject(error);
      });
      child.on("exit", () => watchdog.noteExit());
      child.on("close", (code) => {
        if (watchdog.timedOut()) {
          return;
        }
        watchdog.clear();
        options.signal?.removeEventListener("abort", terminate);
        const result = { ...output(), code: code ?? 1 };
        if (result.code === 0) {
          resolve(result);
        } else {
          reject(new CommandError(command, args, result));
        }
      });
    });
  }
}

export class RecordingRunner implements Runner {
  calls: { command: string; args: readonly string[]; options?: RunOptions }[] =
    [];
  constructor(private readonly responses: RunResult[] = []) {}
  async run(
    command: string,
    args: readonly string[],
    options?: RunOptions,
  ): Promise<RunResult> {
    this.calls.push({ command, args, ...(options ? { options } : {}) });
    return this.responses.shift() ?? { stdout: "", stderr: "", code: 0 };
  }
}

export function withSignal(inner: Runner, signal: AbortSignal): Runner {
  return {
    run: (command, args, options) =>
      inner.run(command, args, { ...options, signal }),
  };
}
