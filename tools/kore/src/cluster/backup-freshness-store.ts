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
  put: (
    key: string,
    value: string,
    replaceWhen?: (stored: string) => boolean,
  ) => Promise<void>;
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

function mayReplace(
  options: FreshnessStoreOptions,
  key: string,
  stored: string,
  replaceWhen: (stored: string) => boolean,
): boolean {
  const { namespace, configMap } = options;
  try {
    return replaceWhen(stored);
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(
      `the stored freshness record for ${key} in ConfigMap ${configMap} in ${namespace} could not be compared with the new record, because it is not readable (${cause}). Remove the key ${key} from ConfigMap ${configMap} in ${namespace}, then run the backup again so it writes its record`,
    );
  }
}

export function freshnessStore(options: FreshnessStoreOptions): FreshnessStore {
  const { namespace, configMap, request } = options;
  const collection = `/api/v1/namespaces/${namespace}/configmaps`;
  const path = `${collection}/${configMap}`;
  return {
    async put(key, value, replaceWhen) {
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
      const stored = existing.data?.[key];
      if (
        replaceWhen !== undefined &&
        stored !== undefined &&
        !mayReplace(options, key, stored, replaceWhen)
      ) {
        return;
      }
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
