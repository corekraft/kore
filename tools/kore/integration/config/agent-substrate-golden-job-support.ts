import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { zstdCompressSync } from "node:zlib";
import { expect } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { rendered } from "./agent-substrate-store-render-support.js";

const scripts = "infra/charts/platform-substrate/files/golden-digest";
export const name = "golden-digest";
export const ledger = "golden-snapshot-digests";
export const setup = "agent-runtime-substrate-setup";
export const tag = "6b1f2c9e-4d7a-4f0b-9a3e-2c8d5e1f7a90";

interface Pod {
  metadata: { labels: Record<string, string> };
  spec: {
    containers: {
      args: string[];
      env: {
        name: string;
        value?: string;
        valueFrom?: { secretKeyRef: { name: string; key: string } };
      }[];
    }[];
  };
}

export interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string };
  data?: Record<string, string>;
  rules?: unknown[];
  subjects?: { name: string }[];
  spec: {
    suspend: boolean;
    jobTemplate: { spec: { backoffLimit: number; template: Pod } };
    podSelector: unknown;
    policyTypes: string[];
    ingress: { from: unknown[] }[];
    egress: unknown[];
  };
}

export const manifests = async (values: string[] = []) =>
  (await rendered(values)) as unknown as Manifest[];

export async function object(
  kind: string,
  called: string,
  values: string[] = [],
) {
  return (await manifests(values)).find(
    (m) => m.kind === kind && m.metadata.name === called,
  )!;
}

export async function job(mode: string) {
  const cron = await object("CronJob", `${name}-${mode}`);
  return { cron, pod: cron.spec.jobTemplate.spec.template };
}

export async function given(mode: string) {
  const { pod } = await job(mode);
  const env: Record<string, string> = {
    KUBERNETES_SERVICE_HOST: "10.43.0.1",
    KUBERNETES_SERVICE_PORT: "443",
    ATE_GOLDEN_STORE_SERVICE_HOST: "10.43.7.7",
    ATE_GOLDEN_STORE_SERVICE_PORT: "8333",
  };
  const secretKeys: string[] = [];
  for (const entry of pod.spec.containers[0]!.env) {
    if (entry.value !== undefined) {
      env[entry.name] = entry.value;
    } else {
      const ref = entry.valueFrom!.secretKeyRef;
      secretKeys.push(`${ref.name}/${ref.key}`);
      env[entry.name] = `made-up ${ref.key}`;
    }
  }
  return { env, secretKeys };
}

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
  const { env } = await given(mode);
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
