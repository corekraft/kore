import type { Json, Reply, Route } from "./openbao-vault-stack-support.js";

export const notFound = (): Reply => ({ status: 404, body: { errors: [] } });

export const written = (): Reply => ({ status: 204 });

export function withData(fields: Json): Reply {
  return { status: 200, body: { ...fields, data: fields } };
}

export const transitKeyRoutes: Route[] = [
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
