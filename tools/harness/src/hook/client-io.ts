import { spawn, spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, rmSync, type Stats } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { hookEnv } from "./client-env.js";
import type { ClientIo } from "./client-main.js";
import type { ClientSocket } from "./serve-client.js";
import { SERVE_FLAG } from "./serve-protocol.js";

const TIMEOUT_MS = 2000;
const OUTPUT_LIMIT = 64 * 1024 * 1024;

async function readAll(input: AsyncIterable<unknown>): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of input) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function cpuMs(): number {
  const usage = process.cpuUsage();
  return (usage.user + usage.system) / 1000;
}

function lstatOrAbsent(path: string): Stats | undefined {
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as { code?: unknown }).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

export function clientIo(): ClientIo {
  const env = hookEnv(process.env);
  return {
    net: {
      connect: (path) => connect(path) as unknown as ClientSocket,
    },
    timers: {
      set: (callback, ms) => setTimeout(callback, ms),
      clear: (handle) => {
        clearTimeout(handle as NodeJS.Timeout);
      },
    },
    timeoutMs: TIMEOUT_MS,
    tmpdir: tmpdir(),
    runtimeDir: process.env["XDG_RUNTIME_DIR"],
    uid: process.getuid?.(),
    lstat: lstatOrAbsent,
    mkdir: (path, mode) => {
      mkdirSync(path, { mode });
    },
    cwd: process.cwd(),
    cpuMs,
    env,
    readStdin: () => readAll(process.stdin),
    unlink: (path) => {
      rmSync(path, { force: true });
    },
    startServer: (bundle, socket) => {
      const child = spawn(process.execPath, [bundle, SERVE_FLAG, socket], {
        detached: true,
        stdio: "ignore",
        env,
      });
      child.on("error", () => undefined);
      child.unref();
    },
    runBundle: (bundle, argv, stdin) => {
      const ran = spawnSync(process.execPath, [bundle, ...argv], {
        input: stdin,
        encoding: "utf8",
        maxBuffer: OUTPUT_LIMIT,
      });
      if (ran.error !== undefined) {
        const code = (ran.error as { code?: unknown }).code;
        return {
          kind: "failed",
          code: typeof code === "string" ? code : undefined,
          message: ran.error.message,
        };
      }
      return {
        kind: "ran",
        output: {
          code: ran.status ?? 1,
          stdout: ran.stdout,
          stderr: ran.stderr,
        },
      };
    },
  };
}
