import { readFileSync, realpathSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { fileURLToPath, pathToFileURL } from "node:url";
import { limitedFetch } from "./secrets-outside-call.js";
import {
  secretsServerSettings,
  type SecretsServerDeps,
  type Variables,
} from "./secrets-server-config.js";
import { secretsListener } from "./secrets-server.js";

export interface EntryDeps extends SecretsServerDeps {
  serve: (
    port: number,
    listener: (
      request: IncomingMessage,
      response: ServerResponse,
    ) => Promise<void>,
  ) => void;
}

export function runEntryPoint(variables: Variables, deps: EntryDeps): number {
  let settings;
  try {
    settings = secretsServerSettings(variables, deps);
  } catch (error) {
    deps.log(error instanceof Error ? error.message : String(error));
    return 1;
  }
  deps.serve(settings.port, secretsListener(settings.options));
  const flag = settings.options.flagOn() ? "on" : "off";
  deps.log(
    `The secrets API listens on port ${settings.port}. The flag secrets-api is ${flag}.`,
  );
  return 0;
}

const productionDeps: EntryDeps = {
  readFile: (path) => readFileSync(path, "utf8"),
  fetch: (url) => limitedFetch(url),
  now: () => Date.now(),
  log: (line) => console.log(line),
  openApiPath: fileURLToPath(
    new URL("./secrets-api.openapi.json", import.meta.url),
  ),
  serve: (port, listener) => {
    createServer((request, response) => {
      void listener(request, response);
    }).listen(port, "0.0.0.0");
  },
};

function isEntryPoint(moduleUrl: string, script: string | undefined): boolean {
  return (
    script !== undefined &&
    moduleUrl === pathToFileURL(realpathSync(script)).href
  );
}

if (isEntryPoint(import.meta.url, process.argv[1])) {
  process.exitCode = runEntryPoint(process.env, productionDeps);
}
