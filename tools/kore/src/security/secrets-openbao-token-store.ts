import type { SecretSummary } from "./secrets-api.js";
import {
  CheckAndSetRefused,
  checkExpectedVersion,
  checkRequestId,
  isCheckAndSetRefusal,
  isReservedName,
  requestKeyOf,
  reservedServiceRefusal,
  TOKEN_SERVICE,
} from "./secrets-token-request.js";
import {
  checkFlag,
  checkPath,
  checkScope,
  checkSuborg,
  isSegment,
  readJson,
  refusal,
  walk,
  type Send,
} from "./secrets-openbao-wire.js";

export interface TokenKeys {
  version: number;
  keys: string[];
}

export interface TokenStore {
  writeToken(
    suborg: string,
    name: string,
    value: string,
    requestId: string,
    expectedVersion: number,
  ): Promise<{ version: number }>;
  readTokenKeys(suborg: string, name: string): Promise<TokenKeys | undefined>;
  listTokens(suborg: string): Promise<SecretSummary[]>;
}

export function tokenStoreMethods(
  options: { flagOn: () => boolean; suborg?: string },
  send: Send,
  mount: string,
  secrets: (value?: string) => readonly string[] = () => [],
): TokenStore {
  return {
    async writeToken(suborg, name, value, requestId, expectedVersion) {
      checkFlag(options.flagOn);
      checkSuborg(suborg);
      checkScope(options.suborg, suborg);
      checkTokenName(name);
      const write = { value, requestId, expectedVersion };
      return putToken(
        send,
        mount,
        `${suborg}/${TOKEN_SERVICE}/${name}`,
        write,
        secrets,
      );
    },
    async readTokenKeys(suborg, name) {
      checkFlag(options.flagOn);
      checkSuborg(suborg);
      checkScope(options.suborg, suborg);
      checkTokenName(name);
      return readKeys(
        send,
        mount,
        `${suborg}/${TOKEN_SERVICE}/${name}`,
        secrets,
      );
    },
    async listTokens(suborg) {
      checkFlag(options.flagOn);
      checkSuborg(suborg);
      checkScope(options.suborg, suborg);
      return walk(send, mount, `${suborg}/${TOKEN_SERVICE}`, "", () =>
        secrets(),
      );
    },
  };
}

async function putToken(
  send: Send,
  mount: string,
  path: string,
  write: { value: string; requestId: string; expectedVersion: number },
  secrets: (value?: string) => readonly string[],
): Promise<{ version: number }> {
  checkRequestId(write.requestId);
  checkExpectedVersion(write.expectedVersion);
  const response = await send("POST", "data", path, {
    data: { value: write.value, [requestKeyOf(write.requestId)]: "" },
    options: { cas: write.expectedVersion },
  });
  if (!response.ok) {
    if (await isCheckAndSetRefusal(response)) {
      throw new CheckAndSetRefused();
    }
    throw await refusal(response, "write", path, mount, secrets(write.value));
  }
  const version = (
    await readJson<{ data?: { version?: unknown } } | null>(response)
  )?.data?.version;
  if (typeof version !== "number") {
    throw new Error(
      `OpenBao answered the write of ${path} without a numeric version. Check that the address reaches the KV v2 API of OpenBao, then read the current version of the token before a retry.`,
    );
  }
  return { version };
}

export function checkSecretPath(path: string): void {
  checkPath(path);
  checkSuborg(path.split("/")[0] ?? "");
  if (isReservedName(path.split("/")[1] ?? "")) {
    throw new Error(reservedServiceRefusal);
  }
}

async function readKeys(
  send: Send,
  mount: string,
  path: string,
  secrets: (value?: string) => readonly string[],
): Promise<TokenKeys | undefined> {
  const response = await send("GET", "subkeys", path);
  if (response.status === 404) {
    return undefined;
  }
  if (!response.ok) {
    throw await refusal(response, "read", path, mount, secrets());
  }
  const { data } = await readJson<{
    data: { metadata?: { version?: number }; subkeys: Record<string, unknown> };
  }>(response);
  const version = data.metadata?.version;
  if (typeof version !== "number") {
    throw new Error(
      `OpenBao answered the read of ${path} without its version. Check that the address reaches the KV v2 API of OpenBao, then try again.`,
    );
  }
  return { version, keys: Object.keys(data.subkeys).sort() };
}

function checkTokenName(name: string): void {
  if (!isSegment(name) || name.includes("/")) {
    throw new Error(
      "The API token name must be one name, such as billing-sync. Rename the token, then retry.",
    );
  }
}
