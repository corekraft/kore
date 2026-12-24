import { spawn } from "node:child_process";

export interface RunOptions {
  cwd?: string;
  input?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
  detached?: boolean;
  inherit?: boolean;
  binary?: boolean;
}
export interface RunResult {
  stdout: string;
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

export class ProcessRunner implements Runner {
  async run(
    command: string,
    args: readonly string[],
    options: RunOptions = {},
  ): Promise<RunResult> {
    if (options.detached === true) {
      const child = spawn(command, [...args], {
        ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
        ...(options.env === undefined ? {} : { env: options.env }),
        detached: true,
        stdio: "ignore",
      });
      child.on("error", () => undefined);
      child.unref();
      return { stdout: "", stderr: "", code: 0 };
    }
    return await new Promise((resolve) => {
      const child = spawn(command, [...args], {
        ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
        ...(options.env === undefined ? {} : { env: options.env }),
        stdio:
          options.inherit === true
            ? "inherit"
            : [options.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      });
      let stdout = "";
      const bytes: Buffer[] = [];
      let stderr = "";
      let timedOut = false;
      const timer =
        options.timeoutMs === undefined
          ? undefined
          : setTimeout(() => {
              timedOut = true;
              child.kill("SIGKILL");
            }, options.timeoutMs);
      child.stdout?.on("data", (chunk: Buffer) => {
        if (options.binary === true) {
          bytes.push(chunk);
        } else {
          stdout += chunk.toString();
        }
      });
      child.stderr?.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on("error", (error) => {
        clearTimeout(timer);
        resolve({ stdout, stderr: error.message, code: 127 });
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (options.binary === true) {
          stdout = Buffer.concat(bytes).toString("base64");
        }
        resolve(
          timedOut
            ? {
                stdout,
                stderr: `${stderr}timed out after ${options.timeoutMs} ms`,
                code: 124,
              }
            : { stdout, stderr, code: code ?? 1 },
        );
      });
      if (options.input !== undefined) {
        child.stdin?.end(options.input);
      }
    });
  }
}
