// The hook client's real adapters (#2354): the socket, the processes, the file and the streams one hook
// call uses. Built into skills/bin/hook-client.mjs, which imports nothing of the harness, so it starts in a
// fraction of the bundle's time. client-main.ts decides what each adapter is called for.
import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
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

/** The environment as text values only: an unset variable is left out. */
function envText(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}

/** The real adapters for clientMain: a Unix socket, detached server starts, a bundle run, and this process. */
export function clientIo(): ClientIo {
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
    cwd: process.cwd(),
    cpuMs,
    env: envText(),
    readStdin: () => readAll(process.stdin),
    unlink: (path) => {
      rmSync(path, { force: true });
    },
    startServer: (bundle, socket) => {
      const child = spawn(process.execPath, [bundle, SERVE_FLAG, socket], {
        detached: true,
        stdio: "ignore",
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
        return undefined;
      }
      return { code: ran.status ?? 1, stdout: ran.stdout, stderr: ran.stderr };
    },
  };
}
