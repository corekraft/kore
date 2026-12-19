import {
  FlagError,
  flagStatePath,
  serviceFlagKeysToRemove,
} from "../flag/index.js";
import type { Api } from "./manifest-source.js";
import { fileAt } from "./hostname-claims-tree.js";

const RELEASE_PATH =
  /^infra\/environments\/([^/]+)\/services\/([^/]+)\.release\.json$/;

export async function serviceFlagBumpCheck(
  read: { api: Api; repo: string; headSha: string },
  path: string,
): Promise<string | undefined> {
  const match = RELEASE_PATH.exec(path);
  const environment = match?.[1];
  const app = match?.[2];
  if (environment === undefined || app === undefined) {
    return undefined;
  }
  const release = await fileAt(read.api, read.repo, path, read.headSha);
  if (release === undefined) {
    return undefined;
  }
  const commit = commitOf(release, path);
  const appRepo = `corekraft/${app}`;
  const flags = await fileAt(read.api, appRepo, "flags.yaml", commit);
  if (flags === undefined) {
    throw new FlagError(
      `${appRepo} has no flags.yaml at commit ${commit}, so its flags cannot be read. Add flags.yaml to ${appRepo} at that commit, then rerun.`,
    );
  }
  const statePath = flagStatePath(environment, app);
  const state = await fileAt(read.api, read.repo, statePath, read.headSha);
  const kept = serviceFlagKeysToRemove(
    entriesOf(flags, `${appRepo} flags.yaml at commit ${commit}`),
    state === undefined ? [] : stateKeysOf(state, statePath),
  );
  if (kept.length === 0) {
    return undefined;
  }
  return `${statePath} keeps the key ${kept.join(", ")}, but ${appRepo} at commit ${commit} names it a service flag. Remove the key from ${statePath} in an earlier pull request, then rerun the bump.`;
}

function commitOf(text: string, path: string): string {
  const commit = fieldOf(fieldOf(parseJson(text, path), "spec"), "commit");
  if (typeof commit !== "string") {
    throw new FlagError(
      `${path} has no string spec.commit, so the app commit cannot be read. Restore the release file from git, then rerun.`,
    );
  }
  return commit;
}

function entriesOf(
  text: string,
  label: string,
): { name: string; source: "file" | "service" }[] {
  const list = fieldOf(parseJson(text, label), "flags");
  if (!Array.isArray(list)) {
    throw new FlagError(
      `${label} has no flags list, so its flags cannot be read. Add a flags list to ${label}, then rerun.`,
    );
  }
  return list.map((entry: unknown) => {
    const name = fieldOf(entry, "name");
    if (typeof name !== "string") {
      throw new FlagError(
        `${label} has an entry with no string name, so the flag cannot be read. Give each entry a name, then rerun.`,
      );
    }
    const source = fieldOf(entry, "source") === "service" ? "service" : "file";
    return { name, source };
  });
}

function stateKeysOf(text: string, path: string): string[] {
  const flags = fieldOf(parseJson(text, path), "flags");
  if (typeof flags !== "object" || flags === null || Array.isArray(flags)) {
    throw new FlagError(
      `${path} has no flags object, so its keys cannot be read. The platform writes this file; restore it from git, then rerun.`,
    );
  }
  return Object.keys(flags);
}

function parseJson(text: string, path: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new FlagError(
      `${path} is not JSON, so it cannot be read. Restore it from git, then rerun.`,
    );
  }
}

function fieldOf(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null || !(key in value)) {
    return undefined;
  }
  return Reflect.get(value, key);
}
