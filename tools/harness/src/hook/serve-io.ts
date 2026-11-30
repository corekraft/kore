// The resident hook server's real adapters (#2539): the socket module, the socket file's own entry, a process
// exit that leaves the socket path alone, timers that never hold the process open, and the check of the
// checkout's directory. serve-hooks.ts decides what each is called for.
import { existsSync, lstatSync } from "node:fs";
import * as net from "node:net";
import { fileURLToPath } from "node:url";
import type { ServeIo } from "./serve-hooks.js";

/** The adapters for a server run from the bundle at `bundleUrl`, which lives at <checkout>/skills/bin. */
export function serveIo(bundleUrl: string): Omit<ServeIo, "answer"> {
  return {
    net: { createServer: net.createServer },
    lstat: (path) => lstatSync(path, { throwIfNoEntry: false }),
    // Closing the server would unlink the socket path, which another server may hold now: exit instead.
    exit: () => process.exit(0),
    timers: {
      // The socket keeps the server alive; a timer alone never does, so a closed server's process ends.
      set: (callback, ms) => setTimeout(callback, ms).unref(),
      clear: (handle) => {
        clearTimeout(handle as NodeJS.Timeout);
      },
    },
    checkoutExists: () =>
      existsSync(fileURLToPath(new URL("../..", bundleUrl))),
  };
}
