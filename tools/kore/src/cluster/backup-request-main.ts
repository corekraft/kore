import { parseArgs } from "node:util";
import type { ApiRequest, ApiResponse } from "./backup-freshness-store.js";
import { inClusterApiRequest } from "./backup-freshness-api.js";
import { backupRequestGroup, expectOk } from "./backup-request.js";

export interface ClientOptions {
  namespace: string;
  name: string;
  clusters: string[];
  request: ApiRequest;
  now: () => number;
  pause: (milliseconds: number) => Promise<void>;
  print: (line: string) => void;
}

export interface ClientInputs {
  namespace: string;
  name: string;
  clusters: string[];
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
  if (typeof parsed !== "object" || parsed === null || !("status" in parsed)) {
    return { phase: undefined, message: undefined };
  }
  const status = parsed.status;
  if (typeof status !== "object" || status === null) {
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
  return `the request ${options.name} was not deleted, because ${reason}: delete it by hand with ${deleteCommand(options)}`;
}

function createFailed(options: ClientOptions, reason: string): string {
  return `the create of request ${options.name} failed (${reason}), so the request may exist: delete it with ${deleteCommand(options)}, then run the release again`;
}

export async function createRequest(options: ClientOptions): Promise<void> {
  let response: ApiResponse;
  try {
    response = await options.request("POST", listPathOf(options.namespace), {
      apiVersion: `${backupRequestGroup}/v1alpha1`,
      kind: "BackupRequest",
      metadata: { name: options.name, namespace: options.namespace },
      spec: { clusters: options.clusters },
    });
  } catch (error) {
    throw new Error(createFailed(options, errorText(error)));
  }
  if (response.status === 409) {
    throw new Error(
      `the request ${options.name} already exists, so another request holds the name: this client touches nothing and exits 1; give this run a new request name and run again`,
    );
  }
  try {
    expectOk(response, `creating the request ${options.name}`);
  } catch (error) {
    throw new Error(createFailed(options, errorText(error)));
  }
}

export async function deleteRequest(options: ClientOptions): Promise<void> {
  try {
    const response = await options.request(
      "DELETE",
      requestPathOf(options.namespace, options.name),
    );
    if (
      response.status !== 404 &&
      (response.status < 200 || response.status >= 300)
    ) {
      options.print(notDeleted(options, `the API answered ${response.status}`));
    }
  } catch (error) {
    options.print(notDeleted(options, errorText(error)));
  }
}

export type Read = { answer: ApiResponse } | { failure: string };

export async function readRequest(options: ClientOptions): Promise<Read> {
  let response: ApiResponse;
  try {
    response = await options.request(
      "GET",
      requestPathOf(options.namespace, options.name),
    );
  } catch (error) {
    return { failure: errorText(error) };
  }
  if (response.status >= 500) {
    return { failure: `the API answered ${response.status}` };
  }
  return {
    answer: expectOk(response, `reading the request ${options.name}`),
  };
}

function lastReadText(read: Read): string {
  return "failure" in read
    ? `the last read failed: ${read.failure}`
    : "the last read showed no result";
}

async function waitForResult(options: ClientOptions): Promise<number> {
  const started = options.now();
  for (;;) {
    const read = await readRequest(options);
    if ("answer" in read) {
      const { phase, message } = statusOf(read.answer.body, options.name);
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
        `no result after 90 minutes for request ${options.name}; ${lastReadText(read)}. Read the backup job's logs, then run the release again`,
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
  dependencies: Omit<ClientOptions, "namespace" | "name" | "clusters">,
): Promise<number> {
  try {
    const inputs = clientInputs(argv, env);
    return await requestBackupAndWait({ ...inputs, ...dependencies });
  } catch (error) {
    dependencies.print(`error: ${errorText(error)}`);
    return 1;
  }
}

type ClientDependencies = Omit<
  ClientOptions,
  "namespace" | "name" | "clusters"
>;

const dnsLabel = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

function parseFlags(argv: readonly string[]) {
  try {
    return parseArgs({
      args: [...argv],
      options: {
        namespace: { type: "string" },
        request: { type: "string" },
        clusters: { type: "string" },
      },
      strict: true,
    }).values;
  } catch (error) {
    throw new Error(
      `${errorText(error)}. The client takes --namespace, --request and --clusters: pass only those flags, or set KORE_BACKUP_NAMESPACE, KORE_BACKUP_REQUEST and KORE_BACKUP_CLUSTERS instead.`,
    );
  }
}

function checkDnsLabel(value: string, flag: string, variable: string): string {
  if (!dnsLabel.test(value)) {
    throw new Error(
      `the ${flag} value "${value}" is not a DNS-1123 label, so it cannot name a path in the API: pass ${flag} or set ${variable} to lowercase letters, digits and hyphens, at most 63 characters, starting and ending with a letter or digit`,
    );
  }
  return value;
}

export function clientInputs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
): ClientInputs {
  const values = parseFlags(argv);
  const namespace = checkDnsLabel(
    values.namespace ?? env["KORE_BACKUP_NAMESPACE"] ?? missingNamespace(),
    "--namespace",
    "KORE_BACKUP_NAMESPACE",
  );
  const name = checkDnsLabel(
    values.request ?? env["KORE_BACKUP_REQUEST"] ?? missingRequest(),
    "--request",
    "KORE_BACKUP_REQUEST",
  );
  const list =
    values.clusters ?? env["KORE_BACKUP_CLUSTERS"] ?? missingClusters();
  const clusters = list
    .split(",")
    .map((cluster) => cluster.trim())
    .filter((cluster) => cluster !== "");
  if (clusters.length === 0) {
    missingClusters();
  }
  return { namespace, name, clusters };
}

function missingNamespace(): never {
  throw new Error(
    "No namespace given. Pass --namespace or set KORE_BACKUP_NAMESPACE to the namespace of the release.",
  );
}

function missingRequest(): never {
  throw new Error(
    "No request name given. Pass --request or set KORE_BACKUP_REQUEST to the name of this run's request.",
  );
}

function missingClusters(): never {
  throw new Error(
    "No clusters given. Pass --clusters or set KORE_BACKUP_CLUSTERS to a comma-separated list of cluster names.",
  );
}

function liveDependencies(env: NodeJS.ProcessEnv): ClientDependencies {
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

if (import.meta.url === `file://${process.argv[1]}`) {
  void runEntryPoint(process.argv.slice(2), process.env, (code) => {
    process.exitCode = code;
  });
}
