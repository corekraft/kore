import type { IdeaRepository } from "../idea/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { ProofSources } from "./app-windows.js";
import { clearanceAccepted, nonprodClearanceAccepted } from "./clearance.js";
import type { OutcomeEnvironment } from "./environment-names.js";
import { nonprodProof } from "./nonprod-proof.js";
import type { Overlay } from "./overlay.js";
import {
  clearanceProof,
  findProof,
  type FoundProof,
  type Judge,
} from "./proof.js";

export interface AuditTarget {
  fs: FileSystem;
  repo: IdeaRepository;
  base: string;
  overlay: Overlay;
  names: OutcomeEnvironment;
  sources: ProofSources;
}

const NO_JUDGE: Judge = () => undefined;

export async function auditProof(
  target: AuditTarget,
  flag: string,
): Promise<FoundProof | undefined> {
  const { fs, repo, base, overlay, names, sources } = target;
  return (
    (await findProof(repo, flag, names, sources, overlay.production)) ??
    (await nonprodRun(target, flag)) ??
    (await clearanceProof(repo, flag, overlay.environment, () =>
      clearanceAccepted(fs, base),
    ))
  );
}

async function nonprodRun(
  { fs, repo, base, overlay }: AuditTarget,
  flag: string,
): Promise<FoundProof | undefined> {
  if (
    overlay.production !== true ||
    !(await nonprodClearanceAccepted(fs, base))
  ) {
    return undefined;
  }
  return (await nonprodProof(repo, flag, NO_JUDGE)).proof;
}
