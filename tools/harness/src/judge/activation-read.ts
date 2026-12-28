import {
  ACTIVATION_RECORDS,
  FLAG_MANIFEST,
  requiresIn,
} from "../flag/index.js";
import type { EntryPair } from "./activation-entry.js";
import type { OverlayName } from "./activation.js";
import { overlayTextsAt, type Api } from "./manifest-source.js";
import type { OverlayPair } from "./activation-rule.js";

const RAW = ["api", "-H", "Accept: application/vnd.github.raw"] as const;
const OVERLAY = /^infra\/environments\/([^/]+)\/environment\.yaml$/;

type Obj = Record<string, unknown>;

function objectOf(text: string): Obj | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Obj)
      : undefined;
  } catch {
    return undefined;
  }
}

async function sideOf(read: () => Promise<string>): Promise<Obj | undefined> {
  try {
    return objectOf(await read());
  } catch {
    return undefined;
  }
}

export async function readOverlayPair(
  api: Api,
  repo: string,
  base: string,
  head: string,
  path: string,
): Promise<OverlayPair> {
  const environment = OVERLAY.exec(path)?.[1] ?? "";
  const at = (ref: string) => () =>
    api([...RAW, `repos/${repo}/contents/${path}?ref=${ref}`]);
  return {
    environment,
    path,
    before: await sideOf(at(base)),
    after: await sideOf(at(head)),
  };
}

export async function readRecordsPair(
  api: Api,
  repo: string,
  base: string,
  head: string,
): Promise<EntryPair> {
  const path = ACTIVATION_RECORDS;
  const at = (ref: string) => () =>
    api([...RAW, `repos/${repo}/contents/${path}?ref=${ref}`]);
  return {
    path,
    before: await sideOf(at(base)),
    after: await sideOf(at(head)),
  };
}

export async function catalogRequires(
  api: Api,
  repo: string,
  head: string,
): Promise<(flag: string) => Promise<string[]>> {
  const text = await api([
    ...RAW,
    `repos/${repo}/contents/${FLAG_MANIFEST}?ref=${head}`,
  ]);
  return async (flag) => requiresIn(text, flag);
}

export async function headOverlayNames(
  api: Api,
  repo: string,
  head: string,
): Promise<OverlayName[]> {
  const listed = await overlayTextsAt(api, repo, head).catch(
    (cause: unknown) => {
      throw new Error(
        `The environment overlays cannot be listed at infra/environments on the head: ${cause instanceof Error ? cause.message : String(cause)}. Check \`gh auth status\` and that infra/environments exists on the head, then rerun.`,
      );
    },
  );
  return listed.map(({ environment, text }) => {
    const manifest = objectOf(text);
    if (manifest === undefined) {
      throw new Error(
        `infra/environments/${environment}/environment.yaml is not a readable JSON object on the head, so the kube context it claims cannot be read. Make the file a JSON object, then rerun.`,
      );
    }
    const context = manifest["kubeContext"];
    return typeof context === "string"
      ? { environment, kubeContext: context }
      : { environment };
  });
}

export async function commentBody(
  api: Api,
  repo: string,
  id: string,
): Promise<string | undefined> {
  const body = (
    await api(["api", `repos/${repo}/issues/comments/${id}`, "--jq", ".body"])
  ).trim();
  return body === "" ? undefined : body;
}
