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
  const parsed: unknown = JSON.parse(body);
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

async function createRequest(options: ClientOptions): Promise<void> {
  expectOk(
    await options.request("POST", listPathOf(options.namespace), {
      apiVersion: `${backupRequestGroup}/v1alpha1`,
      kind: "BackupRequest",
      metadata: { name: options.name, namespace: options.namespace },
      spec: { clusters: options.clusters },
    }),
    `creating the request ${options.name}`,
  );
}

async function deleteRequest(options: ClientOptions): Promise<void> {
  const response = await options.request(
    "DELETE",
    requestPathOf(options.namespace, options.name),
  );
  if (
    response.status !== 404 &&
    (response.status < 200 || response.status >= 300)
  ) {
    options.print(
      `the request ${options.name} was not deleted, because the API answered ${response.status}: delete it by hand with kubectl delete backuprequest ${options.name} -n ${options.namespace}`,
    );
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
    return await waitForResult(options);
  } finally {
    await deleteRequest(options);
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
  const inputs = clientInputs(process.argv.slice(2), process.env);
  requestBackupAndWait({
    ...inputs,
    request: inClusterApiRequest(process.env),
    now: () => Date.now(),
    pause: (milliseconds) =>
      new Promise((resolve) => setTimeout(resolve, milliseconds)),
    print: (line) => console.log(line),
  })
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch((error: unknown) => {
      console.error(
        `error: ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exitCode = 1;
    });
}
