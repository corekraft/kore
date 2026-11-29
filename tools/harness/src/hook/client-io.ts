// The hook client's real adapters (#2354): the socket, the processes, the file and the streams one hook
// call uses. Built into skills/bin/hook-client.mjs, which imports nothing of the harness, so it starts in a
// fraction of the bundle's time. client-main.ts decides what each adapter is called for.
import { spawn, spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, rmSync, type Stats } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { hookEnv } from "./client-env.js";
import type { ClientIo } from "./client-main.js";
import type { ClientSocket } from "./serve-client.js";
import { SERVE_FLAG } from "./serve-protocol.js";

/** How long the server may take before a call runs the bundle itself (#2354). */
const TIMEOUT_MS = 2000;
/** The most a bundle run may print: a context hook prints a page, never this much. */
const OUTPUT_LIMIT = 64 * 1024 * 1024;

async function readAll(input: AsyncIterable<unknown>): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of input) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** The CPU milliseconds this client process has used so far. */
function cpuMs(): number {
  const usage = process.cpuUsage();
  return (usage.user + usage.system) / 1000;
}

/** The path's own entry, or undefined when it is absent; any other error is thrown, so the socket is refused. */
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

/** The real adapters for clientMain: a Unix socket, detached server starts, a bundle run, and this process. */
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
        // The server keeps only what a hook needs, as each request does, so no token outlives the call in it.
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
