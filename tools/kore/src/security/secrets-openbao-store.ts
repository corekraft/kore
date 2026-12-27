import type { SecretDeleteStore } from "./secrets-api.js";
import { SecretsServerFailure } from "./secrets-server-failure.js";
import {
  checkFlag,
  checkPath,
  checkSuborg,
  readJson,
  refusal,
  sendTo,
  walk,
  type Send,
} from "./secrets-openbao-wire.js";

export { SECRETS_API_FLAG } from "./secrets-openbao-wire.js";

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
): SecretDeleteStore {
  const base = options.address.replace(/\/+$/, "");
  const mount = options.mount ?? "kore-suborgs";
  const transport: Transport =
    options.transport ?? ((input, init) => fetch(input, init));

  const send: Send = sendTo(options, base, mount, transport);

  return {
    async write(path, value) {
      guardPath(options, path);
      const response = await send("POST", "data", path, { data: { value } });
      if (!response.ok) {
        throw refusal("write", path, response.status, mount);
      }
      const { data } = await readJson<{ data: { version: number } }>(response);
      return { version: data.version };
    },
    async list(suborg) {
      checkFlag(options.flagOn);
      checkSuborg(suborg);
      checkScope(options.suborg, suborg);
      return walk(send, mount, suborg, "");
    },
    async currentVersion(path) {
      guardPath(options, path);
      const response = await send("GET", "metadata", path);
      if (response.status === 404) {
        return undefined;
      }
      if (!response.ok) {
        throw refusal("read", path, response.status, mount);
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
        throw refusal("delete", path, response.status, mount);
      }
    },
  };
}

function guardPath(options: OpenBaoStoreOptions, path: string): void {
  checkFlag(options.flagOn);
  checkPath(path);
  checkScope(options.suborg, path);
}

function checkScope(scope: string | undefined, target: string): void {
  const suborg = target.split("/")[0]!;
  if (scope !== undefined && suborg !== scope) {
    throw new SecretsServerFailure(
      `This store serves the suborg ${scope}, so it refuses ${target}. Use the store of the suborg of ${target}, then try again.`,
      "other",
    );
  }
}
