import type { Caller, SecretRole, SecretSummary } from "./secrets-api.js";
import type { TokenKeys, TokenStore } from "./secrets-openbao-store.js";
import {
  CheckAndSetRefused,
  checkRequestId,
  isReservedName,
  requestKeyOf,
  reservedSuborgRefusal,
} from "./secrets-token-request.js";
import type { SuborgApiToken } from "./suborg-api-token-store.js";

export const SUBORG_API_TOKEN_FLAG = "suborg-api-token-store";

const permittedName = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const absentVersion = 0;
const firstVersion = absentVersion + 1;
const neutralRefusal =
  "The API token request was refused. Send a token of the suborg that the request names, then retry.";

type WriteStore = Pick<
  TokenStore,
  "writeToken" | "readTokenKeys" | "listTokens"
>;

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
    const written = await writeOnce(store, token, requestId, before);
    log(
      written.resumed
        ? `Keep of API token ${token.name} of suborg ${token.suborg} wrote nothing. The version of request ID ${requestId} stands at version ${written.version}.`
        : `Kept API token ${token.name} of suborg ${token.suborg} at version ${written.version}.`,
    );
    return written;
  }

  return { find, keep };
}

async function writeOnce(
  store: WriteStore,
  token: SuborgApiToken,
  requestId: string,
  before: TokenKeys | undefined,
): Promise<Written> {
  const key = requestKeyOf(requestId);
  if (before !== undefined && before.keys.includes(key)) {
    return resumeAt(before, token);
  }
  try {
    const { version } = await store.writeToken(
      token.suborg,
      token.name,
      token.value,
      requestId,
      absentVersion,
    );
    return { version, resumed: false };
  } catch (error) {
    if (!(error instanceof CheckAndSetRefused)) {
      throw new Error(scrubbed(error, [token.value]));
    }
    const after = await readCurrent(store, token);
    if (after !== undefined && after.keys.includes(key)) {
      return resumeAt(after, token);
    }
    throw new Error(
      after === undefined
        ? deletedNewestRefusal(token, "keep")
        : newerVersionRefusal(token, "keep"),
    );
  }
}

function resumeAt(current: TokenKeys, token: SuborgApiToken): Written {
  if (current.version !== firstVersion) {
    throw new Error(newerVersionRefusal(token, "keep"));
  }
  return { version: current.version, resumed: true };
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

function newerVersionRefusal(token: SuborgApiToken, operation: "keep"): string {
  return `A newer version of API token ${token.name} of suborg ${token.suborg} exists, so ${operation} wrote nothing. Read the current version with find. Then run rotate at that version, but only if this value is still the newest token.`;
}

function deletedNewestRefusal(
  token: SuborgApiToken,
  operation: "keep",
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
