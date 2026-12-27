export interface OpenBaoClient {
  login(jwt: string, role: string): Promise<string>;
  snapshot(token: string): Promise<Buffer>;
  version(): Promise<string>;
}

type Fetch = typeof globalThis.fetch;

export function openbaoClient(
  address: string,
  fetchFn: Fetch = fetch,
): OpenBaoClient {
  const base = `${address.replace(/\/+$/, "")}/v1`;
  return {
    async login(jwt, role) {
      const response = await fetchFn(`${base}/auth/kubernetes/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jwt, role }),
      });
      if (!response.ok) {
        throw new Error(
          `OpenBao refused the Kubernetes login as ${role} (HTTP ${response.status}): check that the role exists and is bound to the ServiceAccount of this job; nothing was read`,
        );
      }
      const answer = (await response.json()) as {
        auth?: { client_token?: unknown };
      };
      const token = answer.auth?.client_token;
      if (typeof token !== "string" || token === "") {
        throw new Error(
          `OpenBao answered the login as ${role} with no client token; nothing was read`,
        );
      }
      return token;
    },
    async snapshot(token) {
      const response = await fetchFn(`${base}/sys/storage/raft/snapshot`, {
        headers: { "X-Vault-Token": token },
      });
      if (!response.ok) {
        throw new Error(
          `OpenBao refused the Raft snapshot (HTTP ${response.status}): check that the snapshot role may read sys/storage/raft/snapshot; nothing was encrypted or stored`,
        );
      }
      return Buffer.from(await response.arrayBuffer());
    },
    async version() {
      const response = await fetchFn(`${base}/sys/seal-status`);
      if (!response.ok) {
        throw new Error(
          `OpenBao did not report its seal status (HTTP ${response.status}), so the snapshot cannot name the server version; nothing was encrypted or stored`,
        );
      }
      const status = (await response.json()) as { version?: unknown };
      if (typeof status.version !== "string" || status.version === "") {
        throw new Error(
          "OpenBao's seal status names no version, so the snapshot cannot name the server version; nothing was encrypted or stored",
        );
      }
      return status.version;
    },
  };
}
