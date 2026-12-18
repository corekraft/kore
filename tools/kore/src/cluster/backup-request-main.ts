import type { ApiRequest } from "./backup-freshness-store.js";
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
