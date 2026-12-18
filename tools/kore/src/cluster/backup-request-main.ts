import { parseArgs } from "node:util";
import type { ApiRequest } from "./backup-freshness-store.js";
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

function statusOf(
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

async function createRequest(options: ClientOptions): Promise<void> {
  const response = await options.request(
    "POST",
    listPathOf(options.namespace),
    {
      apiVersion: `${backupRequestGroup}/v1alpha1`,
      kind: "BackupRequest",
      metadata: { name: options.name, namespace: options.namespace },
      spec: { clusters: options.clusters },
    },
  );
  if (response.status === 409) {
    throw new Error(
      `the request ${options.name} already exists, so another request holds the name: this client touches nothing and exits 1; give this run a new request name and run again`,
    );
  }
  expectOk(response, `creating the request ${options.name}`);
}

function notDeleted(options: ClientOptions, reason: string): string {
  return `the request ${options.name} was not deleted, because ${reason}: delete it by hand with kubectl delete backuprequest ${options.name} -n ${options.namespace}`;
}

async function deleteRequest(options: ClientOptions): Promise<void> {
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

async function waitForResult(options: ClientOptions): Promise<number> {
  const started = options.now();
  for (;;) {
    const response = expectOk(
      await options.request(
        "GET",
        requestPathOf(options.namespace, options.name),
      ),
      `reading the request ${options.name}`,
    );
    const { phase, message } = statusOf(response.body, options.name);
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
    if (options.now() - started >= waitLimitMilliseconds) {
      options.print(
        `no result after 90 minutes for request ${options.name}: read the backup job's logs, then run the release again`,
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

export function clientInputs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
): ClientInputs {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      namespace: { type: "string" },
      request: { type: "string" },
      clusters: { type: "string" },
    },
    strict: true,
  });
  const namespace = values.namespace ?? env["KORE_BACKUP_NAMESPACE"];
  if (namespace === undefined || namespace === "") {
    throw new Error(
      "No namespace given. Pass --namespace or set KORE_BACKUP_NAMESPACE to the namespace of the release.",
    );
  }
  const name = values.request ?? env["KORE_BACKUP_REQUEST"];
  if (name === undefined || name === "") {
    throw new Error(
      "No request name given. Pass --request or set KORE_BACKUP_REQUEST to the name of this run's request.",
    );
  }
  const list = values.clusters ?? env["KORE_BACKUP_CLUSTERS"];
  if (list === undefined || list === "") {
    throw new Error(
      "No clusters given. Pass --clusters or set KORE_BACKUP_CLUSTERS to a comma-separated list of cluster names.",
    );
  }
  const clusters = list
    .split(",")
    .map((cluster) => cluster.trim())
    .filter((cluster) => cluster !== "");
  return { namespace, name, clusters };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  Promise.resolve()
    .then(() =>
      runClientCommand(process.argv.slice(2), process.env, {
        request: inClusterApiRequest(process.env),
        now: () => Date.now(),
        pause: (milliseconds) =>
          new Promise((resolve) => setTimeout(resolve, milliseconds)),
        print: (line) => console.log(line),
      }),
    )
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch((error: unknown) => {
      console.error(`error: ${errorText(error)}`);
      process.exitCode = 1;
    });
}
