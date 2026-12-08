import { existsSync, lstatSync } from "node:fs";
import * as net from "node:net";
import { fileURLToPath } from "node:url";
import type { ServeIo } from "./serve-hooks.js";

export function serveIo(bundleUrl: string): Omit<ServeIo, "answer"> {
  return {
    net: { createServer: net.createServer },
    lstat: (path) => lstatSync(path, { throwIfNoEntry: false }),
    exit: () => process.exit(0),
    timers: {
      set: (callback, ms) => setTimeout(callback, ms).unref(),
      clear: (handle) => {
        clearTimeout(handle as NodeJS.Timeout);
      },
    },
    now: () => performance.now(),
    checkoutExists: () =>
      existsSync(fileURLToPath(new URL("../..", bundleUrl))),
  };
}
