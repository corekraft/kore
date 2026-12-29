import type { SecretDeleteStore } from "./secrets-api.js";
import {
  checkFlag,
  checkPath,
  checkScope,
  checkSuborg,
  readJson,
  refusal,
  sendTo,
  walk,
  type Send,
} from "./secrets-openbao-wire.js";
import {
  checkSecretPath,
  tokenStoreMethods,
  type TokenStore,
} from "./secrets-openbao-token-store.js";
import { isReservedName } from "./secrets-token-request.js";
import { limitedFetch } from "./secrets-outside-call.js";

export { SECRETS_API_FLAG } from "./secrets-openbao-wire.js";
export type { TokenKeys, TokenStore } from "./secrets-openbao-token-store.js";

export type Transport = (input: string, init: RequestInit) => Promise<Response>;

export interface OpenBaoStoreOptions {
  address: string;
  token: () => string | Promise<string>;
  flagOn: () => boolean;
  transport?: Transport | undefined;
  mount?: string;
  suborg?: string;
}

export function openBaoSecretStore(
  options: OpenBaoStoreOptions,
): SecretDeleteStore & TokenStore {
  const base = options.address.replace(/\/+$/, "");
  const mount = options.mount ?? "kore-suborgs";
  const transport: Transport =
    options.transport ?? ((input, init) => limitedFetch(input, init));

  const issued = { token: "" };
  const send: Send = sendTo(options, base, mount, transport, (token) => {
    issued.token = token;
  });
  const secrets = (value?: string): readonly string[] =>
    value === undefined ? [issued.token] : [issued.token, value];

  return {
    async write(path, value) {
      guardPath(options, path);
      const response = await send("POST", "data", path, { data: { value } });
      if (!response.ok) {
        throw await refusal(response, "write", path, mount, secrets(value));
      }
      const { data } = await readJson<{ data: { version: number } }>(response);
      return { version: data.version };
    },
    async list(suborg) {
      checkFlag(options.flagOn);
      checkSuborg(suborg);
      checkScope(options.suborg, suborg);
      const all = await walk(send, mount, suborg, "", () => secrets());
      return all.filter((s) => !isReservedName(s.name.split("/")[0] ?? ""));
    },
    ...tokenStoreMethods(options, send, mount, secrets),
    async currentVersion(path) {
      guardPath(options, path);
      const response = await send("GET", "metadata", path);
      if (response.status === 404) {
        return undefined;
      }
      if (!response.ok) {
        throw await refusal(response, "read", path, mount, secrets());
      }
      const { data } = await readJson<{
        data: { current_version: number };
      }>(response);
      return data.current_version;
    },
    async delete(path) {
      guardPath(options, path);
      const response = await send("DELETE", "metadata", path);
      if (!response.ok) {
        throw await refusal(response, "delete", path, mount, secrets());
      }
    },
  };
}

function guardPath(options: OpenBaoStoreOptions, path: string): void {
  checkFlag(options.flagOn);
  checkPath(path);
  checkScope(options.suborg, path);
  checkSecretPath(path);
}
