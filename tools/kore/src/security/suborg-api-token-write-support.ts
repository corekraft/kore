import type { Caller } from "./secrets-api.js";
import type { TokenStore } from "./secrets-openbao-store.js";
import { CheckAndSetRefused, requestKeyOf } from "./secrets-token-request.js";
import type {
  SuborgApiToken,
  TokenConsumer,
} from "./suborg-api-token-store.js";
import { suborgApiTokenWriter } from "./suborg-api-token-write.js";

const word = (...parts: string[]) => parts.join("-");

export const requestA = "0b7e2c4a-6f1d-4e8b-9a3c-5d2f1e0c9b8a";
export const requestB = "5c1a9e3f-2b7d-4f60-8e2a-7d9c0b1f4a6e";

export const acmeCaller: Caller = { suborg: "acme", roles: ["read", "write"] };
export const globexCaller: Caller = {
  suborg: "globex",
  roles: ["read", "write"],
};
export const acmeReader: Caller = { suborg: "acme", roles: ["read"] };
export const acmeWriter: Caller = { suborg: "acme", roles: ["write"] };
export const globexRoleless: Caller = { suborg: "globex", roles: [] };

export const acmeBilling: SuborgApiToken = {
  suborg: "acme",
  name: "billing-sync",
  value: word("token", "acme", "billing", "sync"),
};

export const acmeBillingRotated: SuborgApiToken = {
  ...acmeBilling,
  value: word("token", "acme", "billing", "sync", "two"),
};

export const acmeBillingNewer: SuborgApiToken = {
  ...acmeBilling,
  value: word("token", "acme", "billing", "sync", "newer"),
};

export const globexBilling: SuborgApiToken = {
  suborg: "globex",
  name: "billing-sync",
  value: word("token", "globex", "billing", "sync"),
};

export const consumers: readonly TokenConsumer[] = [
  { name: "billing-job", token: acmeBilling },
  { name: "billing-report-job", token: acmeBilling },
  { name: "audit-job", token: { ...acmeBilling, name: "audit-sync" } },
  { name: "ledger-job", token: globexBilling },
];

interface Held {
  version: number;
  value: string;
  requestId: string;
}

export interface Write {
  suborg: string;
  name: string;
  value: string;
  requestId: string;
}

export interface Fake {
  store: Pick<TokenStore, "writeToken" | "readTokenKeys" | "listTokens">;
  writes: Write[];
  calls: string[];
  logs: string[];
  failure: { write?: string; list?: string };
  held: Map<string, Held>;
  deleteNewest: (suborg: string, name: string) => void;
}

export function fakeStore(): Fake {
  const held = new Map<string, Held>();
  const deleted = new Set<string>();
  const writes: Write[] = [];
  const calls: string[] = [];
  const logs: string[] = [];
  const failure: { write?: string; list?: string } = {};
  const store: Pick<TokenStore, "writeToken" | "readTokenKeys" | "listTokens"> =
    {
      async readTokenKeys(suborg, name) {
        calls.push(`readTokenKeys ${suborg} ${name}`);
        const key = `${suborg}/${name}`;
        const current = held.get(key);
        if (current === undefined || deleted.has(key)) {
          return undefined;
        }
        return {
          version: current.version,
          keys: [requestKeyOf(current.requestId), "value"],
        };
      },
      async listTokens(suborg) {
        calls.push(`listTokens ${suborg}`);
        if (failure.list !== undefined) {
          throw new Error(failure.list);
        }
        return [...held.entries()]
          .filter(([key]) => key.startsWith(`${suborg}/`))
          .map(([key, item]) => ({
            name: key.slice(suborg.length + 1),
            versions: [item.version],
          }));
      },
      async writeToken(suborg, name, value, requestId, expectedVersion) {
        calls.push(`writeToken ${suborg} ${name} expected ${expectedVersion}`);
        if (failure.write !== undefined) {
          throw new Error(failure.write);
        }
        const key = `${suborg}/${name}`;
        const current = held.get(key)?.version ?? 0;
        if (expectedVersion !== current) {
          throw new CheckAndSetRefused();
        }
        held.set(key, { version: current + 1, value, requestId });
        writes.push({ suborg, name, value, requestId });
        return { version: current + 1 };
      },
    };
  const deleteNewest = (suborg: string, name: string) => {
    deleted.add(`${suborg}/${name}`);
  };
  return { store, writes, calls, logs, failure, held, deleteNewest };
}

export function writerFor(fake: Fake, flagOn = true) {
  return suborgApiTokenWriter({
    store: fake.store,
    flagOn: () => flagOn,
    log: (line) => fake.logs.push(line),
  });
}
