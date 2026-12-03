import { createHash } from "node:crypto";
import {
  environments,
  FlagError,
  readOverlay,
  type Overlay,
} from "../flag/index.js";
import { IdeaError } from "../idea/index.js";
import {
  PROVENANCE_FLAG,
  recordedOutcomeReader,
  wiringValue,
  type ProvenancePorts,
} from "../outcome/index.js";
import type { Clock, FileSystem, Runner } from "../runtime/index.js";

const LOCAL = "local";
const COMMIT = /^[0-9a-f]{40}$/;

async function overlayOr<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof FlagError) {
      throw new IdeaError(error.message);
    }
    throw error;
  }
}

export async function provenanceOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return overlayOr(async () => {
    if (!(await environments(fs, root)).includes(LOCAL)) {
      return false;
    }
    const overlay = await readOverlay(fs, root, LOCAL);
    return overlay.features[PROVENANCE_FLAG] === true;
  });
}

export function liveProofReaders(fs: FileSystem, clock: Clock, root: string) {
  return {
    recordedOutcome: recordedOutcomeReader(fs, clock, root),
    provenance: () => provenanceOn(fs, root),
  };
}

async function commitOf(runner: Runner, root: string): Promise<string> {
  const options = { cwd: root };
  const status = await runner.run(
    "git",
    ["status", "--porcelain", "--untracked-files=no"],
    options,
  );
  if (status.code !== 0) {
    throw new IdeaError(
      `git status failed in ${root} (${status.stderr.trim()}), so the build the proof ran on cannot be read. Fix the checkout, then rerun.`,
    );
  }
  if (status.stdout.trim() !== "") {
    throw new IdeaError(
      `${root} has uncommitted changes to tracked files, so the build the proof ran on is not a commit. Commit them, then rerun \`harness outcome record\`.`,
    );
  }
  const head = await runner.run("git", ["rev-parse", "HEAD"], options);
  const commit = head.stdout.trim();
  if (head.code !== 0 || !COMMIT.test(commit)) {
    throw new IdeaError(
      `git rev-parse HEAD did not name a commit in ${root}, so the build the proof ran on cannot be read. Fix the checkout, then rerun.`,
    );
  }
  return commit;
}

function kubeContextOf(overlay: Overlay): string | undefined {
  const manifest: unknown = JSON.parse(overlay.text);
  if (
    typeof manifest === "object" &&
    manifest !== null &&
    "kubeContext" in manifest &&
    typeof manifest.kubeContext === "string"
  ) {
    return manifest.kubeContext;
  }
  return undefined;
}

function describeOverlays(overlays: Overlay[]): string {
  return overlays
    .map(
      (overlay) =>
        `${overlay.environment} (kubeContext ${kubeContextOf(overlay) ?? "none"})`,
    )
    .join(", ");
}

async function overlayNamed(
  fs: FileSystem,
  root: string,
  environment: string,
): Promise<Overlay> {
  const names = await environments(fs, root);
  if (names.includes(environment)) {
    return readOverlay(fs, root, environment);
  }
  const overlays = await Promise.all(
    names.map((name) => readOverlay(fs, root, name)),
  );
  const matches = overlays.filter(
    (overlay) => kubeContextOf(overlay) === environment,
  );
  const [only, ...rest] = matches;
  if (only !== undefined && rest.length === 0) {
    return only;
  }
  if (matches.length === 0) {
    throw new FlagError(
      `No overlay is named "${environment}", and no overlay sets kubeContext "${environment}". Overlays: ${describeOverlays(overlays) || "none"}. Record the proof under one of those names, or set the matching overlay's kubeContext to "${environment}" in its environment.yaml, then rerun.`,
    );
  }
  throw new FlagError(
    `${matches.map((overlay) => overlay.environment).join(", ")} all set kubeContext "${environment}", so the proof cannot tell which environment it ran on. Give each overlay its own kubeContext in its environment.yaml, then rerun.`,
  );
}

function featuresDigest(features: Record<string, boolean>): string {
  const text = Object.keys(features)
    .sort()
    .map((name) => `${name}=${String(features[name])}\n`)
    .join("");
  return `sha256:${createHash("sha256").update(text, "utf8").digest("hex")}`;
}

export function provenancePorts(
  fs: FileSystem,
  runner: Runner,
  root: string,
): ProvenancePorts {
  return {
    enabled: () => provenanceOn(fs, root),
    build: () => commitOf(runner, root),
    wiring: (flag, environment) =>
      overlayOr(async () => {
        const overlay = await overlayNamed(fs, root, environment);
        return wiringValue(
          flag,
          overlay.features[flag] === true,
          featuresDigest(overlay.features),
        );
      }),
  };
}
