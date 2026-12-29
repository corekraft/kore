import { createServer } from "node:http";

export type Json = Record<string, unknown>;

export interface FakeState {
  sanitized: unknown;
  writes: string[];
  mounts: Map<string, Json>;
  auth: Map<string, Json>;
  authConfig: Map<string, Json>;
  policies: Map<string, unknown>;
  roles: Map<string, Json>;
  transitKeys: Map<string, Json>;
}

export interface Reply {
  status: number;
  body?: unknown;
}

export interface FakeOpenBao {
  state: FakeState;
  close: () => void;
}

interface Route {
  method: string;
  pattern: RegExp;
  handle: (state: FakeState, json: Json, match: RegExpExecArray) => Reply;
}

const notFound = (): Reply => ({ status: 404, body: { errors: [] } });

const written = (): Reply => ({ status: 204 });

function withData(fields: Json): Reply {
  return { status: 200, body: { ...fields, data: fields } };
}

const routes: Route[] = [
  {
    method: "GET",
    pattern: /^auth\/token\/lookup-self$/,
    handle: () =>
      withData({
        id: "fake",
        policies: ["root"],
        path: "",
        meta: {},
        ttl: 0,
        renewable: false,
        expire_time: null,
      }),
  },
  {
    method: "POST",
    pattern: /^auth\/token\/create$/,
    handle: () => ({
      status: 200,
      body: {
        auth: {
          client_token: "fake-child",
          policies: ["default"],
          lease_duration: 0,
          renewable: false,
        },
      },
    }),
  },
  {
    method: "GET",
    pattern: /^sys\/seal-status$/,
    handle: () => ({
      status: 200,
      body: { sealed: false, initialized: true, version: "2.3.0" },
    }),
  },
  {
    method: "GET",
    pattern: /^sys\/config\/state\/sanitized$/,
    handle: (state) => ({ status: 200, body: { data: state.sanitized } }),
  },
  {
    method: "GET",
    pattern: /^sys\/mounts\/(.+)\/tune$/,
    handle: () =>
      withData({
        default_lease_ttl: 0,
        max_lease_ttl: 0,
        force_no_cache: false,
        token_type: "default-service",
      }),
  },
  {
    method: "GET",
    pattern: /^sys\/mounts\/auth\/(.+)$/,
    handle: (state, _json, match) => {
      const entry = state.auth.get(match[1] ?? "");
      if (!entry) {
        return notFound();
      }
      return withData({
        type: entry.type,
        accessor: entry.accessor,
        config: {},
      });
    },
  },
  {
    method: "POST",
    pattern: /^sys\/mounts\/(.+)$/,
    handle: (state, json, match) => {
      state.mounts.set(match[1] ?? "", json);
      return written();
    },
  },
  {
    method: "GET",
    pattern: /^sys\/mounts\/(.+)$/,
    handle: (state, _json, match) => {
      const entry = state.mounts.get(match[1] ?? "");
      if (!entry) {
        return notFound();
      }
      return withData({
        type: entry.type,
        description: entry.description ?? "",
        options: entry.options ?? {},
        config: {},
      });
    },
  },
  {
    method: "POST",
    pattern: /^sys\/auth\/(.+)$/,
    handle: (state, json, match) => {
      state.auth.set(match[1] ?? "", {
        type: json.type,
        accessor: `auth_${String(json.type)}_0a1b2c`,
      });
      return written();
    },
  },
  {
    method: "POST",
    pattern: /^auth\/.+\/config$/,
    handle: (state, json, match) => {
      state.authConfig.set(match[0], json);
      return written();
    },
  },
  {
    method: "GET",
    pattern: /^auth\/.+\/config$/,
    handle: (state, _json, match) => {
      const entry = state.authConfig.get(match[0]);
      if (!entry) {
        return notFound();
      }
      return withData(entry);
    },
  },
  {
    method: "POST",
    pattern: /^sys\/policies\/acl\/(.+)$/,
    handle: (state, json, match) => {
      state.policies.set(match[1] ?? "", json.policy);
      return written();
    },
  },
  {
    method: "GET",
    pattern: /^sys\/policies\/acl\/(.+)$/,
    handle: (state, _json, match) => {
      const name = match[1] ?? "";
      if (!state.policies.has(name)) {
        return notFound();
      }
      const policy = state.policies.get(name);
      return { status: 200, body: { name, policy, rules: policy } };
    },
  },
  {
    method: "POST",
    pattern: /^auth\/.+\/role\/.+$/,
    handle: (state, json, match) => {
      state.roles.set(match[0], json);
      return written();
    },
  },
  {
    method: "GET",
    pattern: /^auth\/.+\/role\/.+$/,
    handle: (state, _json, match) => {
      const entry = state.roles.get(match[0]);
      if (!entry) {
        return notFound();
      }
      return withData(entry);
    },
  },
  {
    method: "POST",
    pattern: /^([^/]+)\/keys\/([^/]+)$/,
    handle: (state, json, match) => {
      const name = match[2] ?? "";
      state.transitKeys.set(`${match[1]}/keys/${name}`, {
        ...json,
        name,
        deletion_allowed: false,
        derived: false,
        convergent_encryption: false,
        min_available_version: 0,
        min_decryption_version: 1,
        min_encryption_version: 0,
        latest_version: 1,
        auto_rotate_period: 0,
        key_size: 0,
        supports_encryption: false,
        supports_decryption: false,
        supports_signing: true,
        supports_derivation: false,
        keys: {
          "1": {
            name,
            public_key: `example-public-key-of-${name}-version-1`,
          },
        },
      });
      return written();
    },
  },
  {
    method: "POST",
    pattern: /^([^/]+)\/keys\/([^/]+)\/config$/,
    handle: (state, json, match) => {
      const key = `${match[1]}/keys/${match[2]}`;
      const entry = state.transitKeys.get(key);
      if (!entry) {
        return notFound();
      }
      state.transitKeys.set(key, { ...entry, ...json });
      return written();
    },
  },
  {
    method: "GET",
    pattern: /^([^/]+)\/keys\/([^/]+)$/,
    handle: (state, _json, match) => {
      const entry = state.transitKeys.get(`${match[1]}/keys/${match[2]}`);
      if (!entry) {
        return notFound();
      }
      return withData(entry);
    },
  },
];

export function route(
  state: FakeState,
  method: string,
  path: string,
  json: Json,
): Reply {
  for (const candidate of routes) {
    const match = candidate.pattern.exec(path);
    if (candidate.method === method && match) {
      return candidate.handle(state, json, match);
    }
  }
  return {
    status: 404,
    body: { errors: [`fake OpenBao has no route for ${method} ${path}`] },
  };
}

export function initialState(name: string): FakeState {
  return {
    sanitized: { cluster_name: name },
    writes: [],
    mounts: new Map(),
    auth: new Map(),
    authConfig: new Map(),
    policies: new Map(),
    roles: new Map(),
    transitKeys: new Map(),
  };
}

export function startFakeOpenBao(
  port: number,
  name: string,
): Promise<FakeOpenBao> {
  const state = initialState(name);
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const path = new URL(
        request.url ?? "/",
        "http://127.0.0.1",
      ).pathname.replace(/^\/v1\//, "");
      const method =
        request.method === "PUT" ? "POST" : (request.method ?? "GET");
      const text = Buffer.concat(chunks).toString("utf8");
      const json = text === "" ? {} : (JSON.parse(text) as Json);
      if (method !== "GET" && path !== "auth/token/create") {
        state.writes.push(`${method} ${path}`);
      }
      const reply = route(state, method, path, json);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(reply.body === undefined ? "" : JSON.stringify(reply.body));
    });
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      resolve({ state, close: () => server.close() });
    });
  });
}
