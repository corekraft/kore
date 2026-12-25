import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { zstdCompressSync } from "node:zlib";
import { expect } from "vitest";
import { findRoot } from "../../src/config/index.js";

const scripts = "infra/charts/platform-substrate/files/golden-digest";
export const ledger = "golden-snapshot-digests";
export const setup = "agent-runtime-substrate-setup";
export const tag = "6b1f2c9e-4d7a-4f0b-9a3e-2c8d5e1f7a90";

export const env = {
  KUBERNETES_SERVICE_HOST: "10.43.0.1",
  KUBERNETES_SERVICE_PORT: "443",
  ATE_GOLDEN_STORE_SERVICE_HOST: "10.43.7.7",
  ATE_GOLDEN_STORE_SERVICE_PORT: "8333",
  ATESPACE: "agent-runtime",
  AWS_REGION: "us-east-1",
  STORE_BUCKET: "ate-golden",
  LEDGER_NAMESPACE: setup,
  LEDGER_NAME: ledger,
  AWS_ACCESS_KEY_ID: "a made-up key",
  AWS_SECRET_ACCESS_KEY: "a made-up secret",
};

const files: Record<string, Buffer> = {
  "manifest.json": Buffer.from("{}"),
  "pages.img.zstd": zstdCompressSync(Buffer.from("made-up pages")),
};
const prefix = `atespaces/agent-runtime/tags/${tag}/`;

export async function run(
  mode: string,
  fail?: (url: URL) => boolean,
  code = "ETIMEDOUT",
  waits: number[] = [],
  { slow = 0, held }: { slow?: number; held?: Record<string, string> } = {},
) {
  let clock = Date.parse("2026-12-30T10:00:00Z");
  const asked: string[] = [];
  const printed: string[] = [];
  const file = join(await findRoot(), scripts, "job.mjs");
  const { digestJob } = await import(pathToFileURL(file).href);
  const written: { data: Record<string, string> }[] = [];
  const outcome = await digestJob({
    mode,
    env,
    token: "a made-up token",
    wait: async (milliseconds: number) => {
      waits.push(milliseconds);
      clock += milliseconds;
    },
    now: () => new Date(clock),
    log: (line: string) => printed.push(line),
    fetch: async (target: string | URL, init: RequestInit = {}) => {
      const url = new URL(target);
      asked.push(url.href);
      if (fail?.(url)) {
        clock += slow;
        throw new TypeError("fetch failed", {
          cause: { code, address: url.hostname },
        });
      }
      if (url.host === "10.43.7.7:8333") {
        if (url.searchParams.has("list-type")) {
          const keys = Object.keys(files).map(
            (key) => `<Contents><Key>${prefix}${key}</Key></Contents>`,
          );
          return new Response(
            `<ListBucketResult>${keys.join("")}</ListBucketResult>`,
          );
        }
        const stored = files[url.pathname.split("/").at(-1)!]!;
        return new Response(new Uint8Array(stored));
      }
      expect(url.href).toBe(
        `https://10.43.0.1/api/v1/namespaces/${setup}/configmaps/${ledger}`,
      );
      if (init.method === "PUT") {
        written.push(JSON.parse(init.body as string));
      }
      return new Response(
        JSON.stringify({ metadata: { name: ledger }, data: held }),
      );
    },
  });
  return { outcome, written, asked, printed };
}

export const atStore = (url: URL) => url.host === "10.43.7.7:8333";
