import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { clientInputs } from "./backup-request-inputs.js";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { inClusterApiRequest } from "./backup-freshness-api.js";
import { backupRequestGroup } from "./backup-request.js";

export interface ClientOptions {
  namespace: string;
  name: string;
  request: ApiRequest;
  now: () => number;
  pause: (milliseconds: number) => Promise<void>;
  print: (line: string) => void;
}

const pauseMilliseconds = 30 * 1000;
const waitLimitMilliseconds = 90 * 60 * 1000;

function listPathOf(namespace: string): string {
  return `/apis/${backupRequestGroup}/v1alpha1/namespaces/${namespace}/backuprequests`;
}

function requestPathOf(namespace: string, name: string): string {
  return `${listPathOf(namespace)}/${name}`;
}

export function statusOf(
  body: string,
  name: string,
): { phase: string | undefined; message: string | undefined } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new Error(
      `the request ${name} answered with text that is not JSON: check that the API server serves the BackupRequest path as JSON, then run the release again`,
    );
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(
      `the request ${name} answered with a body that is not a JSON object: check that the API server serves the BackupRequest path as a JSON object, then run the release again`,
    );
  }
  if (!("status" in parsed)) {
    return { phase: undefined, message: undefined };
  }
  const status = parsed.status;
  if (typeof status !== "object" || status === null || Array.isArray(status)) {
    throw new Error(
      `the request ${name} has a status that is not an object: check the BackupRequest API, then run the release again`,
    );
  }
  const phase =
    "phase" in status && typeof status.phase === "string"
      ? status.phase
      : undefined;
  const message =
    "message" in status && typeof status.message === "string"
      ? status.message
      : undefined;
  return { phase, message };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function deleteCommand(options: ClientOptions): string {
  return `kubectl delete backuprequest ${options.name} -n ${options.namespace}`;
}

function notDeleted(options: ClientOptions, reason: string): string {
  return `the request ${options.name} was not deleted, because ${reason}: delete it by hand. Run this command against the cluster where the hook ran. ${deleteCommand(options)}`;
}

function createFixOf(response: ApiResponse): string {
  if (
    (response.status === 400 || response.status === 422) &&
    response.body.includes("clusters")
  ) {
    return "The definition still requires spec.clusters, so it is the old one: backup-request-hook is off here, and it turns on only through harness flag activate, after its live-run outcome is recorded. Do not run this request until then.";
  }
  return failureFix(response.status, true);
}

function createFailed(options: ClientOptions, reason: string): string {
  return `the create of request ${options.name} failed (${reason}), so the request may exist: delete it with ${deleteCommand(options)}, then run the release again`;
}

function failureFix(status: number, isCreate: boolean): string {
  if (status === 401 || status === 403) {
    return "The release hook's service account was not accepted, or lacks this right: grant it create, get and delete on backuprequests in this namespace through the Role that the release hook uses, then run the release again.";
  }
  if (status === 404) {
    return "The namespace does not exist: check the namespace the release passes, then run the release again.";
  }
  if (status === 429) {
    return "The API server is limiting requests: wait, then run the hook again.";
  }
  if (isCreate && (status === 400 || status === 422)) {
    return "The create body is wrong: check the request name, then run the release again.";
  }
  if (status === 408 || status >= 500) {
    return "The API server failed: run the hook again after it recovers.";
  }
  return "The API server refused the request: check the request name and the release hook's inputs, then run the release again.";
}

export async function createRequest(options: ClientOptions): Promise<void> {
  let response: ApiResponse;
  try {
    response = await options.request("POST", listPathOf(options.namespace), {
      apiVersion: `${backupRequestGroup}/v1alpha1`,
      kind: "BackupRequest",
      metadata: { name: options.name, namespace: options.namespace },
      spec: {},
    });
  } catch (error) {
    throw new Error(createFailed(options, errorText(error)));
  }
  if (response.status >= 200 && response.status < 300) {
    return;
  }
  if (response.status === 409) {
    throw new Error(
      `the request ${options.name} already exists, so another request holds the name: this client touches nothing and exits 1; give this run a new request name and run again`,
    );
  }
  const reason = `creating the request ${options.name} failed with HTTP ${response.status}: ${response.body.trim()}. ${createFixOf(response)}`;
  const retry = response.status === 408 || response.status >= 500;
  throw new Error(retry ? createFailed(options, reason) : reason);
}

export async function deleteRequest(options: ClientOptions): Promise<void> {
  try {
    const path = requestPathOf(options.namespace, options.name);
    const response = await options.request("DELETE", path);
    const succeeded = response.status >= 200 && response.status < 300;
    if (response.status !== 404 && !succeeded) {
      const reason = `the API answered ${response.status}: ${response.body.trim()}. ${failureFix(response.status, false)}`;
      options.print(notDeleted(options, reason));
    }
  } catch (error) {
    options.print(notDeleted(options, errorText(error)));
  }
}

export type Read = { answer: ApiResponse } | { failure: string };

export async function readRequest(options: ClientOptions): Promise<Read> {
  let response: ApiResponse;
  try {
    const path = requestPathOf(options.namespace, options.name);
    response = await options.request("GET", path);
  } catch (error) {
    return { failure: errorText(error) };
  }
  if (retryableStatus(response.status)) {
    return {
      failure: `the API answered ${response.status}: ${response.body.trim()}`,
    };
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error(
      `reading the request ${options.name} failed with HTTP ${response.status}: ${response.body.trim()}. ${failureFix(response.status, false)}`,
    );
  }
  return { answer: response };
}

type Observed =
  | { phase: string | undefined; message: string | undefined }
  | { failure: string };

function observe(read: Read, name: string): Observed {
  if ("failure" in read) {
    return read;
  }
  try {
    return statusOf(read.answer.body, name);
  } catch (error) {
    return { failure: errorText(error) };
  }
}

async function waitForResult(options: ClientOptions): Promise<number> {
  const started = options.now();
  for (;;) {
    const observed = observe(await readRequest(options), options.name);
    if ("phase" in observed) {
      const { phase, message } = observed;
      if (phase === "Succeeded") {
        options.print(`the backup of request ${options.name} succeeded`);
        return 0;
      }
      if (phase === "Failed" || phase === "Refused") {
        options.print(
          `the backup of request ${options.name} is ${phase}: ${message ?? "no reason was recorded, so read the backup job's logs"}`,
        );
        return 1;
      }
    }
    if (options.now() - started >= waitLimitMilliseconds) {
      options.print(
        `no result after 90 minutes for request ${options.name}; ${"failure" in observed ? `the last read failed: ${observed.failure}` : "the last read showed no result"}. Read the backup job's logs, then run the release again`,
      );
      return 1;
    }
    await options.pause(pauseMilliseconds);
  }
}

export async function requestBackupAndWait(
  options: ClientOptions,
): Promise<number> {
  try {
    await createRequest(options);
  } catch (error) {
    options.print(errorText(error));
    return 1;
  }
  try {
    return await waitForResult(options);
  } catch (error) {
    options.print(errorText(error));
    return 1;
  } finally {
    await deleteRequest(options);
  }
}

export async function runClientCommand(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  dependencies: Omit<ClientOptions, "namespace" | "name">,
): Promise<number> {
  try {
    const inputs = clientInputs(argv, env);
    return await requestBackupAndWait({ ...inputs, ...dependencies });
  } catch (error) {
    dependencies.print(`error: ${errorText(error)}`);
    return 1;
  }
}

type ClientDependencies = Omit<ClientOptions, "namespace" | "name">;

function liveDependencies(env: NodeJS.ProcessEnv): ClientDependencies {
  if (env["KUBERNETES_SERVICE_HOST"] === undefined) {
    throw new Error(
      "the request client cannot reach the API server, because KUBERNETES_SERVICE_HOST is not set: run the request client in a pod of the cluster, such as the release hook's job, where Kubernetes sets that variable",
    );
  }
  return {
    request: inClusterApiRequest(env),
    now: () => Date.now(),
    pause: (milliseconds) =>
      new Promise((resolve) => setTimeout(resolve, milliseconds)),
    print: (line) => console.log(line),
  };
}

export async function runEntryPoint(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  setExitCode: (code: number) => void,
  dependenciesOf: (
    env: NodeJS.ProcessEnv,
  ) => ClientDependencies = liveDependencies,
): Promise<void> {
  try {
    setExitCode(await runClientCommand(argv, env, dependenciesOf(env)));
  } catch (error) {
    console.error(`error: ${errorText(error)}`);
    setExitCode(1);
  }
}

export function isEntryPoint(
  moduleUrl: string,
  script: string | undefined,
  realpath: (path: string) => string = realpathSync,
): boolean {
  if (script === undefined) {
    return false;
  }
  return moduleUrl === pathToFileURL(realpath(script)).href;
}

if (isEntryPoint(import.meta.url, process.argv[1])) {
  void runEntryPoint(process.argv.slice(2), process.env, (code) => {
    process.exitCode = code;
  });
}

function retryableStatus(status: number): boolean {
  return status === 404 || status === 408 || status === 429 || status >= 500;
}
