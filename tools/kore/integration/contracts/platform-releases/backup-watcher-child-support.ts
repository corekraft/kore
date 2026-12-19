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

const serviceAccountFiles = new Map<string, string>([
  [
    `${serviceAccountDirectory}/token`,
    process.env["KORE_TEST_SERVICE_ACCOUNT_TOKEN"] ?? "",
  ],
  [`${serviceAccountDirectory}/namespace`, "kore-test"],
  [`${serviceAccountDirectory}/ca.crt`, "fake-ca"],
]);

fs.readFile = ((path: string) => {
  const content = serviceAccountFiles.get(path);
  return content === undefined
    ? Promise.reject(
        new Error(
          `The watcher read ${String(path)}, which the contract test does not fake: the watcher may read only the token, namespace and ca.crt of the service account.`,
        ),
      )
    : Promise.resolve(content);
}) as unknown as typeof fs.readFile;

https.request = ((options: http.RequestOptions, callback: never) => {
  const host = process.env["KUBERNETES_SERVICE_HOST"];
  const port = process.env["KUBERNETES_SERVICE_PORT"];
  if (
    typeof options !== "object" ||
    options.hostname !== host ||
    String(options.port) !== port
  ) {
    throw new Error(
      `The watcher called the API at ${String(options.hostname)}:${String(options.port)}, but the contract test fakes only ${String(host)}:${String(port)}: the watcher must call the host and port of KUBERNETES_SERVICE_HOST and KUBERNETES_SERVICE_PORT.`,
    );
  }
  return http.request(options, callback);
}) as unknown as typeof https.request;

syncBuiltinESMExports();
