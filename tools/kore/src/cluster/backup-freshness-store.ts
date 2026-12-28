export interface ApiResponse {
  status: number;
  body: string;
}

export type ApiRequest = (
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
) => Promise<ApiResponse>;

export interface FreshnessStoreOptions {
  namespace: string;
  configMap: string;
  request: ApiRequest;
}

export interface FreshnessStore {
  put: (key: string, value: string) => Promise<void>;
  get: (key: string) => Promise<string | undefined>;
}

interface ConfigMapObject {
  data?: Record<string, string>;
  [field: string]: unknown;
}

function succeeded(response: ApiResponse): boolean {
  return response.status >= 200 && response.status < 300;
}

function refused(
  action: string,
  options: FreshnessStoreOptions,
  response: ApiResponse,
): Error {
  const { namespace, configMap } = options;
  const prefix = `${action} the freshness record ConfigMap ${configMap} in ${namespace} failed with HTTP ${response.status}: ${response.body.trim()}.`;
  const remedy =
    response.status === 401 || response.status === 403
      ? `The backup job's Role in ${namespace} must grant get, create and update on ConfigMaps there`
      : "The backup is stored, but its freshness record is missing: fix the API error above, then write the record or run a new backup";
  return new Error(`${prefix} ${remedy}`);
}

export function freshnessStore(options: FreshnessStoreOptions): FreshnessStore {
  const { namespace, configMap, request } = options;
  const collection = `/api/v1/namespaces/${namespace}/configmaps`;
  const path = `${collection}/${configMap}`;
  return {
    async get(key) {
      const current = await request("GET", path);
      if (current.status === 404) {
        return undefined;
      }
      if (!succeeded(current)) {
        throw refused("reading", options, current);
      }
      const existing = JSON.parse(current.body) as ConfigMapObject;
      return existing.data?.[key];
    },
    async put(key, value) {
      const current = await request("GET", path);
      if (current.status === 404) {
        const created = await request("POST", collection, {
          apiVersion: "v1",
          kind: "ConfigMap",
          metadata: { name: configMap, namespace },
          data: { [key]: value },
        });
        if (!succeeded(created)) {
          throw refused("creating", options, created);
        }
        return;
      }
      if (!succeeded(current)) {
        throw refused("reading", options, current);
      }
      const existing = JSON.parse(current.body) as ConfigMapObject;
      const updated = await request("PUT", path, {
        ...existing,
        data: { ...existing.data, [key]: value },
      });
      if (!succeeded(updated)) {
        throw refused("updating", options, updated);
      }
    },
  };
}
