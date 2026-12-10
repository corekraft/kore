import type { FileSystem } from "../runtime/index.js";
import { FlagError } from "./overlay.js";

export interface AppRelease {
  path: string;
  commit: string;
  digest: string;
}

export function releasePath(environment: string, app: string): string {
  return `infra/environments/${environment}/services/${app}.release.json`;
}

export async function readAppRelease(
  fs: FileSystem,
  root: string,
  environment: string,
  app: string,
): Promise<AppRelease> {
  const path = releasePath(environment, app);
  const text = await fs.readFile(`${root}/${path}`).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new FlagError(
        `${path} does not exist, so ${app} has no current digest to match. The platform writes this file on a release; activate the flag after the app's first release.`,
      );
    }
    throw error;
  });
  const release = parseRelease(text, path);
  return {
    path,
    commit: release.spec.commit,
    digest: currentDigest(path, app, release.spec.components),
  };
}

function parseRelease(text: string, path: string): ReleaseDocument {
  try {
    return JSON.parse(text) as ReleaseDocument;
  } catch {
    throw new FlagError(
      `${path} is not JSON, so the app's current digest cannot be read. The platform writes this file; restore it from git, then rerun.`,
    );
  }
}

interface ReleaseDocument {
  spec: { commit: string; components: Record<string, { digest: string }> };
}

function currentDigest(
  path: string,
  app: string,
  components: Record<string, { digest: string }>,
): string {
  const digests = [...new Set(Object.values(components).map((c) => c.digest))];
  if (digests.length === 0) {
    throw new FlagError(
      `${path} holds no component, so ${app} has no current digest to match. The platform writes this file on a release; restore it from git, then rerun.`,
    );
  }
  if (digests.length > 1) {
    throw new FlagError(
      `${path} holds two digests, one for frontend and one for bff, so ${app} has no single current digest and no app flag turns on until they match. Wait for the next release that rebuilds both, then rerun.`,
    );
  }
  return digests[0] as string;
}
