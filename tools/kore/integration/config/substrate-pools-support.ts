import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { findRoot } from "../../src/config/index.js";

export const chart = "infra/charts/platform-substrate-pools";

export interface Secret {
  metadata: { name: string; namespace: string };
  data: { pool: string; [entry: string]: string };
}

export type Reply = (secret: Secret) => { status: number; message?: string };

export async function createPools(
  reply: Reply = () => ({ status: 201 }),
  atespace = "golden-space",
) {
  const root = await findRoot();
  const script = await import(
    pathToFileURL(join(root, chart, "files/pools.mjs")).href
  );
  const sent: {
    method: string;
    url: string;
    authorization: string;
    secret: Secret;
  }[] = [];
  const lines: string[] = [];
  const done = script.createPools({
    token: "sa-token",
    atespace,
    log: (line: string) => lines.push(line),
    fetch: async (
      url: string,
      init: {
        method: string;
        headers: Record<string, string>;
        body: string;
      },
    ) => {
      const secret = JSON.parse(init.body) as Secret;
      sent.push({
        method: init.method,
        url,
        authorization: init.headers.authorization!,
        secret,
      });
      const { status, message } = reply(secret);
      return { status, json: async () => ({ message }) };
    },
  });
  const error = await done.then(
    () => undefined,
    (cause: Error) => cause.message,
  );
  return { sent, lines, error };
}

export const textOf = (secret: Secret, entry: string) =>
  Buffer.from(secret.data[entry]!, "base64").toString();

export const identitiesOf = (secret: Secret, entry: string) =>
  JSON.parse(textOf(secret, entry)).identities;
