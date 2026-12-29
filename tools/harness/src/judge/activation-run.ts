import {
  ACTIVATION_RECORDS,
  clearanceAccepted,
  nonprodClearanceAccepted,
} from "../flag/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { headOutcomes } from "./activation-outcomes.js";
import { activationCheck, type ActivationResult } from "./activation.js";
import {
  catalogRequires,
  commentBody,
  headOverlayNames,
  readOverlayPair,
  readRecordsPair,
} from "./activation-read.js";
import type { ChangedFile } from "./diff.js";
import { mergeBaseOf, type Api } from "./manifest-source.js";

const OVERLAY = /^infra\/environments\/[^/]+\/environment\.yaml$/;

export interface ActivationTarget {
  repo: string;
  baseSha: string;
  headSha: string;
  body: string;
  files: readonly ChangedFile[];
  api: Api;
  stop?: (() => Promise<string | undefined>) | undefined;
}

export interface ActivationSource {
  context: CommandContext;
  stop?: (() => Promise<string | undefined>) | undefined;
}

export async function activationOf(
  context: CommandContext,
  target: ActivationTarget,
): Promise<ActivationResult> {
  const { deps } = context;
  const { repo, headSha, api, files } = target;
  const main = await bundleMainRoot(deps);
  const base = await mergeBaseOf(api, repo, target.baseSha, headSha);
  const overlays = await Promise.all(
    files
      .filter((f) => OVERLAY.test(f.path) && !f.deleted)
      .map((f) => readOverlayPair(api, repo, base, headSha, f.path)),
  );
  const requires = await catalogRequires(api, repo, headSha).catch(
    (cause: unknown) => async () => {
      throw cause;
    },
  );
  const touchesRecords = files.some((f) => f.path === ACTIVATION_RECORDS);
  const records = touchesRecords
    ? await readRecordsPair(api, repo, base, headSha)
    : undefined;
  return activationCheck({
    files,
    body: target.body,
    overlays,
    environments: () => headOverlayNames(api, repo, headSha),
    records,
    requires,
    outcomes: headOutcomes(api, repo, headSha),
    clearance: async () =>
      main === undefined ? false : clearanceAccepted(deps.fs, main),
    nonprodAccepted: async () =>
      main === undefined ? false : nonprodClearanceAccepted(deps.fs, main),
    stop: target.stop ?? unreadableStop,
    comment: (id) => commentBody(api, repo, id),
  });
}

const unreadableStop = async (): Promise<string | undefined> => {
  throw new Error(
    "the owner's stop was not read for this precheck, so an activation cannot pass",
  );
};
