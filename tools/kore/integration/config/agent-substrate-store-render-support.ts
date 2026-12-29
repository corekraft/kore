import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

export const run = promisify(execFile);
export const store = "ate-golden-store";

export interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string };
  spec?: Record<string, unknown> & {
    template?: {
      spec: {
        automountServiceAccountToken?: boolean;
        securityContext?: Record<string, unknown>;
        containers: {
          args?: string[];
          command?: string[];
          lifecycle?: { postStart: { exec: { command: string[] } } };
          name?: string;
          image?: string;
          env?: { name: string; valueFrom?: unknown }[];
          ports?: { name: string; containerPort: number }[];
          resources?: unknown;
          readinessProbe?: {
            exec?: { command: string[] };
            httpGet?: { path: string; port: string };
          };
          livenessProbe?: { tcpSocket?: { port: string } };
          securityContext?: Record<string, unknown>;
          volumeMounts?: { name: string; mountPath: string }[];
        }[];
        volumes?: {
          name: string;
          secret?: {
            secretName: string;
            items?: { key: string; path: string }[];
          };
        }[];
      };
    };
    volumeClaimTemplates?: {
      metadata: { labels?: Record<string, string> };
      spec: { storageClassName?: string };
    }[];
  };
}

export async function rendered(values: string[] = []): Promise<Manifest[]> {
  const { stdout } = await run("helm", [
    "template",
    "kore-agent-substrate",
    join(await findRoot(), "infra/charts/platform-substrate"),
    "--namespace",
    "ate-system",
    ...values,
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

export async function object(kind: string, values: string[] = []) {
  return (await rendered(values)).find(
    (m) => m.kind === kind && m.metadata.name === store,
  )!;
}

export async function pod(values: string[] = []) {
  return (await object("StatefulSet", values)).spec!.template!.spec;
}

export async function mountedIdentities(values: string[] = []) {
  const { containers, volumes } = await pod(values);
  const volume = volumes!.find((v) => v.secret)!;
  const mount = containers[0]!.volumeMounts!.find(
    (m) => m.name === volume.name,
  )!;
  return {
    secret: volume.secret!.secretName,
    items: volume.secret!.items,
    read: containers[0]!.args!.filter((a) => a.startsWith("-s3.config=")),
    at: mount.mountPath,
  };
}
