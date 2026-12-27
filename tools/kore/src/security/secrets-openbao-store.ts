import type { SecretDeleteStore } from "./secrets-api.js";
import {
  SecretsServerFailure,
  type FailureCause,
} from "./secrets-server-failure.js";
import {
  checkFlag,
  checkPath,
  checkSuborg,
  readJson,
  refusal,
  walk,
  type Send,
} from "./secrets-openbao-wire.js";

export { SECRETS_API_FLAG } from "./secrets-openbao-wire.js";

export type Transport = (input: string, init: RequestInit) => Promise<Response>;

const noTokenMessage =
  "The token source gave no OpenBao token. Check the token source of the secrets API, then try again.";

function tokenCauseOf(error: unknown): FailureCause {
  return error instanceof SecretsServerFailure
    ? error.failureCause
    : "no-token";
}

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

  const send: Send = async (method, route, key, body, query = "") => {
    const token = await Promise.resolve(options.token()).catch(
      (error: unknown) => {
        throw new SecretsServerFailure(noTokenMessage, tokenCauseOf(error));
      },
    );
    const url = `${base}/v1/${mount}/${route}/${key.split("/").map(encodeURIComponent).join("/")}${query}`;
    const init: RequestInit = {
      method,
      headers: { "X-Vault-Token": token, "Content-Type": "application/json" },
    };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
    }
    try {
      return await transport(url, init);
    } catch {
      throw new SecretsServerFailure(
        `OpenBao cannot be reached at ${base}. Check the address and that OpenBao is running and unsealed, then try again.`,
        "unreachable",
      );
    }
  };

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
