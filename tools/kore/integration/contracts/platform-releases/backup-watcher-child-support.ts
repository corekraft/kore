import fs from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import { registerHooks, syncBuiltinESMExports } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith(".") && specifier.endsWith(".js")) {
        return next(`${specifier.slice(0, -3)}.ts`, context);
      }
      throw error;
    }
  },
});

const serviceAccountDirectory = "/var/run/secrets/kubernetes.io/serviceaccount";
const watchIntervalMilliseconds = 30_000;
const fastIntervalMilliseconds = 50;

const realDateNow = Date.now.bind(Date);
const realPerformanceNow = performance.now.bind(performance);
const realHrtimeBigint = process.hrtime.bigint.bind(process.hrtime);
const realSetTimeout = globalThis.setTimeout;
const realReadFile = fs.readFile.bind(fs);
let shiftMilliseconds = 0;

process.on("message", (message: unknown) => {
  const shift = (message as { shiftMilliseconds?: number }).shiftMilliseconds;
  if (shift !== undefined) {
    shiftMilliseconds = shift;
  }
});

class ShiftedDate extends Date {
  constructor(...args: [] | [number | string | Date]) {
    if (args[0] === undefined) {
      super(realDateNow() + shiftMilliseconds);
    } else {
      super(args[0]);
    }
  }

  static override now(): number {
    return realDateNow() + shiftMilliseconds;
  }
}

globalThis.Date = ShiftedDate as DateConstructor;
performance.now = () => realPerformanceNow() + shiftMilliseconds;
process.hrtime.bigint = () =>
  realHrtimeBigint() + BigInt(shiftMilliseconds) * 1_000_000n;

const fastSetTimeout = ((
  handler: (...args: unknown[]) => void,
  milliseconds?: number,
  ...args: unknown[]
) =>
  realSetTimeout(
    handler,
    milliseconds === watchIntervalMilliseconds
      ? fastIntervalMilliseconds
      : milliseconds,
    ...args,
  )) as typeof setTimeout;
globalThis.setTimeout = fastSetTimeout;

fs.readFile = ((path: string, ...rest: unknown[]) =>
  typeof path === "string" && path.startsWith(serviceAccountDirectory)
    ? Promise.resolve("fake")
    : (realReadFile as (...all: unknown[]) => Promise<unknown>)(
        path,
        ...rest,
      )) as typeof fs.readFile;

https.request = ((options: http.RequestOptions, callback: never) =>
  http.request(options, callback)) as unknown as typeof https.request;

syncBuiltinESMExports();
