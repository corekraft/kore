import type { Caller, SecretRole, SecretSummary } from "./secrets-api.js";
import type { TokenKeys, TokenStore } from "./secrets-openbao-store.js";
import {
  aheadVersionRefusal,
  CheckAndSetRefused,
  checkRequestId,
  isReservedName,
  requestKeyOf,
  reservedSuborgRefusal,
} from "./secrets-token-request.js";
import {
  suborgTokenStore,
  type SuborgApiToken,
  type TokenConsumer,
} from "./suborg-api-token-store.js";

export const SUBORG_API_TOKEN_FLAG = "suborg-api-token-store";

const permittedName = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const neutralRefusal =
  "The API token request was refused. Send a token of the suborg that the request names, then retry.";

type WriteStore = Pick<
  TokenStore,
  "writeToken" | "listTokens" | "readTokenKeys"
>;
type Operation = "keep" | "rotate";

export interface Rollout {
  consumers: readonly TokenConsumer[];
  rollUnlessOlder: (consumer: string, version: number) => Promise<void>;
}

export interface Written {
  version: number;
  resumed: boolean;
}

export interface SuborgApiTokenWriteOptions {
  store: WriteStore;
  flagOn: () => boolean;
  log: (line: string) => void;
}

interface Gate {
  flagOn: () => boolean;
  log: (line: string) => void;
}

export function suborgApiTokenWriter({
  store,
  flagOn,
  log,
}: SuborgApiTokenWriteOptions) {
  const gate: Gate = { flagOn, log };

  async function find(
    caller: Caller,
    suborg: string,
    name: string,
  ): Promise<SecretSummary | undefined> {
    guardRequest(gate, caller, suborg, name, "read");
    const summaries = await store.listTokens(suborg);
    return summaries.find((summary) => summary.name === name);
  }

  async function keep(
    caller: Caller,
    token: SuborgApiToken,
    requestId: string,
  ): Promise<Written> {
    guardRequest(gate, caller, token.suborg, token.name, "write");
    checkRequestId(requestId);
    const before = await readCurrent(store, token);
    const attempt: Attempt = {
      requestId,
      expectedVersion: 0,
      operation: "keep",
    };
    const written = await writeOnce(store, token, attempt, before);
    log(
      written.resumed
        ? `Keep of API token ${token.name} of suborg ${token.suborg} wrote nothing. The version of request ID ${requestId} stands at version ${written.version}.`
        : `Kept API token ${token.name} of suborg ${token.suborg} at version ${written.version}.`,
    );
    return written;
  }

  async function rotate(
    caller: Caller,
    token: SuborgApiToken,
    requestId: string,
    expectedVersion: number,
    rollout: Rollout,
  ) {
    guardRequest(gate, caller, token.suborg, token.name, "write");
    checkRequestId(requestId);
    checkRotateVersion(token, expectedVersion);
    const before = await readCurrent(store, token);
    if (before === undefined) {
      throw new Error(await missingRefusal(store, token));
    }
    const attempt: Attempt = {
      requestId,
      expectedVersion,
      operation: "rotate",
    };
    const written = await writeOnce(store, token, attempt, before);
    const { rolled, failed } = await rollConsumers(
      token,
      rollout,
      written.version,
      log,
    );
    log(rotateLog(token, requestId, written, rolled.length, failed.length));
    return { ...written, rolled, failed };
  }

  return { find, keep, rotate };
}

function rotateLog(
  token: SuborgApiToken,
  requestId: string,
  written: Written,
  rolled: number,
  failed: number,
): string {
  const summary = `${rolled} rolled, ${failed} failed.`;
  return written.resumed
    ? `Rotate of API token ${token.name} of suborg ${token.suborg} wrote nothing. The version of request ID ${requestId} stands at version ${written.version}: ${summary}`
    : `Rotated API token ${token.name} of suborg ${token.suborg} to version ${written.version}: ${summary}`;
}

async function readCurrent(
  store: WriteStore,
  token: SuborgApiToken,
): Promise<TokenKeys | undefined> {
  try {
    return await store.readTokenKeys(token.suborg, token.name);
  } catch (error) {
    throw new Error(scrubbed(error, [token.value]));
  }
}

interface Attempt {
  requestId: string;
  expectedVersion: number;
  operation: Operation;
}

async function writeOnce(
  store: WriteStore,
  token: SuborgApiToken,
  attempt: Attempt,
  before: TokenKeys | undefined,
): Promise<Written> {
  const { requestId, expectedVersion, operation } = attempt;
  const key = requestKeyOf(requestId);
  if (before !== undefined && before.keys.includes(key)) {
    return resumeAt(before, token, attempt);
  }
  try {
    const { version } = await store.writeToken(
      token.suborg,
      token.name,
      token.value,
      requestId,
      expectedVersion,
    );
    return { version, resumed: false };
  } catch (error) {
    if (!(error instanceof CheckAndSetRefused)) {
      throw new Error(scrubbed(error, [token.value]));
    }
    const after = await readCurrent(store, token);
    if (after !== undefined && after.keys.includes(key)) {
      return resumeAt(after, token, attempt);
    }
    throw new Error(
      after === undefined
        ? deletedNewestRefusal(token, operation)
        : staleText(after.version, token, attempt),
    );
  }
}

function resumeAt(
  current: TokenKeys,
  token: SuborgApiToken,
  attempt: Attempt,
): Written {
  if (current.version !== attempt.expectedVersion + 1) {
    throw new Error(staleText(current.version, token, attempt));
  }
  return { version: current.version, resumed: true };
}

function staleText(now: number, token: SuborgApiToken, attempt: Attempt) {
  if (attempt.operation === "rotate" && attempt.expectedVersion > now) {
    return aheadVersionRefusal(token, now, attempt.expectedVersion);
  }
  return newerVersionRefusal(token, attempt.operation);
}

async function rollConsumers(
  token: SuborgApiToken,
  rollout: Rollout,
  version: number,
  log: (line: string) => void,
) {
  const rolled: string[] = [];
  const failed: { consumer: string; message: string }[] = [];
  for (const consumer of suborgTokenStore.rotate(token, rollout.consumers)
    .rolled) {
    const held = rollout.consumers
      .filter((item) => item.name === consumer)
      .map((item) => item.token.value);
    try {
      await rollout.rollUnlessOlder(consumer, version);
      rolled.push(consumer);
    } catch (error) {
      const message = scrubbed(error, [token.value, ...held]);
      failed.push({ consumer, message });
      log(
        `Consumer ${consumer} did not roll to API token ${token.name} of suborg ${token.suborg} at version ${version}. Run rotate again with the same request ID and the same expected version. Cause: ${message}`,
      );
    }
  }
  return { rolled, failed };
}

function checkRotateVersion(token: SuborgApiToken, expectedVersion: number) {
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new Error(
      `The expected version of API token ${token.name} must be a whole number from 1 up, such as 2. Read the current version with find, then retry.`,
    );
  }
}

async function missingRefusal(
  store: WriteStore,
  token: SuborgApiToken,
): Promise<string> {
  const summaries = await store
    .listTokens(token.suborg)
    .catch((error: unknown) => {
      throw new Error(scrubbed(error, [token.value]));
    });
  return summaries.some((summary) => summary.name === token.name)
    ? deletedNewestRefusal(token, "rotate")
    : notKeptRefusal(token);
}

function notKeptRefusal(token: SuborgApiToken): string {
  return `No API token named ${token.name} is kept in suborg ${token.suborg}, so it cannot rotate yet. Run keep for it first, then rotate it.`;
}

function newerVersionRefusal(
  token: SuborgApiToken,
  operation: Operation,
): string {
  const head = `A newer version of API token ${token.name} of suborg ${token.suborg} exists, so ${operation} wrote nothing.`;
  if (operation === "keep") {
    return `${head} Read the current version with find. Then run rotate at that version, but only if this value is still the newest token.`;
  }
  return `${head} Send again only if this value is still the newest token, and read the current version first with find.`;
}

function deletedNewestRefusal(
  token: SuborgApiToken,
  operation: Operation,
): string {
  return `The newest version of API token ${token.name} of suborg ${token.suborg} was deleted or destroyed, so ${operation} wrote nothing. If an operator restores that version in OpenBao, then run rotate at that version. If that version does not come back, keep the token under a new name and move its consumers to that name.`;
}

function guardRequest(
  gate: Gate,
  caller: Caller,
  suborg: string,
  name: string,
  need: SecretRole,
): void {
  if (!gate.flagOn()) {
    throw new Error(
      `The ${SUBORG_API_TOKEN_FLAG} flag is off, so the API token write path refuses every call. Ask the owner to activate ${SUBORG_API_TOKEN_FLAG} after its live proof is recorded, then retry.`,
    );
  }
  if (!permittedName.test(suborg)) {
    throw new Error(
      "The suborg must be one name of lowercase letters, digits and hyphens, such as acme. Check the suborg that the request names, then retry.",
    );
  }
  if (!permittedName.test(name)) {
    throw new Error(
      "The API token name must be one name of lowercase letters, digits and hyphens, such as billing-sync. Check the name that the request gives, then retry.",
    );
  }
  if (caller.suborg !== suborg) {
    gate.log(
      `Refused API token ${name} of suborg ${suborg} to the caller of suborg ${caller.suborg}. No store was read or written.`,
    );
    throw new Error(neutralRefusal);
  }
  if (isReservedName(suborg)) {
    throw new Error(reservedSuborgRefusal(suborg));
  }
  if (!caller.roles.includes(need)) {
    throw new Error(
      `The API token request lacks the ${need} role that it needs. Send a token of suborg ${suborg} that holds the ${need} role, then retry.`,
    );
  }
}

function scrubbed(error: unknown, values: readonly string[]): string {
  const text = error instanceof Error ? error.message : String(error);
  return values.reduce(
    (rest, value) =>
      value === "" ? rest : rest.split(value).join("[token value removed]"),
    text,
  );
}
