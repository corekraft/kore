import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

export interface LineStreamOptions {
  cwd?: string;
  env?: Record<string, string>;
}

export interface LineStream {
  lines(
    command: string,
    args: readonly string[],
    options?: LineStreamOptions,
  ): AsyncIterable<string>;
}

type Ending = { code: number | null } | { error: Error };

export class ProcessLineStream implements LineStream {
  async *lines(
    command: string,
    args: readonly string[],
    options: LineStreamOptions = {},
  ): AsyncGenerator<string> {
    const child = spawn(command, [...args], {
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      ...(options.env === undefined ? {} : { env: options.env }),
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (child.stdout === null) {
      throw new Error(`${command} started without a stdout to read`);
    }
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const ending = new Promise<Ending>((resolve) => {
      child.once("error", (error) => resolve({ error }));
      child.once("close", (code) => resolve({ code }));
    });
    const lines = createInterface({ input: child.stdout });
    let completed = false;
    try {
      for await (const line of lines) {
        yield line;
      }
      completed = true;
    } finally {
      lines.close();
      if (!completed && child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
      }
    }
    const end = await ending;
    if ("error" in end) {
      throw new Error(`${command} could not start: ${end.error.message}`);
    }
    if (end.code !== 0) {
      const said = stderr.trim();
      throw new Error(
        `${command} ${args.join(" ")} ended with exit code ${end.code}${said === "" ? "" : `: ${said}`}`,
      );
    }
  }
}
