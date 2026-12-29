import { openBaoSecretStore, type Transport } from "./secrets-openbao-store.js";

export const address = "https://openbao.test:8200";
export const dataRoute = "/v1/kore-suborgs/data/";
export const metadataRoute = "/v1/kore-suborgs/metadata/";
export const subkeysRoute = "/v1/kore-suborgs/subkeys/";
export const value = ["value", "under", "test"].join("-");
export const oldValue = ["value", "before", "test"].join("-");
export const openBaoToken = ["openbao", "test"].join("-");
export const requestId = "0b7e2c4a-6f1d-4e8b-9a3c-5d2f1e0c9b8a";
export const otherRequestId = "5c1a9e3f-2b7d-4f60-8e2a-7d9c0b1f4a6e";
export const requestKey = `request-${requestId}`;

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function keyOf(path: string, route: string): string {
  return decodeURIComponent(path.slice(route.length));
}

function childrenOf(stored: Stored, folder: string): string[] {
  const prefix = `${folder}/`;
  const rests = [...stored.keys()]
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));
  const children = rests.map((rest) =>
    rest.includes("/") ? `${rest.split("/")[0]}/` : rest,
  );
  return [...new Set(children)];
}

type Stored = Map<string, Record<string, string>[]>;

function answerWrite(stored: Stored, key: string, body: string): Response {
  const { data, options } = JSON.parse(body) as {
    data: Record<string, string>;
    options?: { cas?: number };
  };
  const versions = stored.get(key) ?? [];
  if (options?.cas !== undefined && options.cas !== versions.length) {
    return json(400, {
      errors: ["check-and-set parameter did not match the current version"],
    });
  }
  const next = [...versions, data];
  stored.set(key, next);
  return json(200, { data: { version: next.length } });
}

function answerSubkeys(stored: Stored, key: string): Response {
  const versions = stored.get(key);
  const current = versions?.at(-1);
  if (versions === undefined || current === undefined) {
    return json(404, { errors: [] });
  }
  return json(200, {
    data: {
      metadata: { version: versions.length },
      subkeys: Object.fromEntries(Object.keys(current).map((k) => [k, null])),
    },
  });
}

function answerMetadata(stored: Stored, key: string, list: boolean): Response {
  if (list) {
    const keys = childrenOf(stored, key);
    return keys.length === 0
      ? json(404, { errors: [] })
      : json(200, { data: { keys } });
  }
  const versions = stored.get(key);
  return versions === undefined
    ? json(404, { errors: [] })
    : json(200, {
        data: {
          versions: Object.fromEntries(
            versions.map((_, index) => [String(index + 1), {}]),
          ),
        },
      });
}

function answer(stored: Stored, url: URL, method: string, body: string) {
  if (method === "POST" && url.pathname.startsWith(dataRoute)) {
    return answerWrite(stored, keyOf(url.pathname, dataRoute), body);
  }
  if (method === "GET" && url.pathname.startsWith(subkeysRoute)) {
    return answerSubkeys(stored, keyOf(url.pathname, subkeysRoute));
  }
  if (method === "GET" && url.pathname.startsWith(metadataRoute)) {
    return answerMetadata(
      stored,
      keyOf(url.pathname, metadataRoute),
      url.searchParams.get("list") === "true",
    );
  }
  return json(404, { errors: [] });
}

export function fakeBao() {
  const requests: { method: string; path: string; body: string }[] = [];
  const stored: Stored = new Map();
  const transport: Transport = async (input, init) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? init.body : "";
    requests.push({ method, path: url.pathname, body });
    return answer(stored, url, method, body);
  };
  const seed = (key: string, data: Record<string, string>) => {
    stored.set(key, [...(stored.get(key) ?? []), data]);
  };
  return { transport, requests, seed };
}

export function storeFor(bao: ReturnType<typeof fakeBao>, flagOn = true) {
  return openBaoSecretStore({
    address,
    token: () => openBaoToken,
    flagOn: () => flagOn,
    transport: bao.transport,
  });
}

export function transportAnswering(response: Response): Transport {
  return async () => response;
}

export function storeAnswering(transport: Transport) {
  return openBaoSecretStore({
    address,
    token: () => openBaoToken,
    flagOn: () => true,
    transport,
  });
}
