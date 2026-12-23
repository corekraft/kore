import type { ChangedFile } from "./diff.js";

export const STAGED_RELEASE = "staged-release";

const RELEASE_FILE =
  /^infra\/environments\/nonprod\/services\/[^/]+\.release\.json$/;
const RENDER_LINE = /^\s*Prod render:\s*(.*?)\s*$/i;
const REVERT_LINE = /^\s*Revert:\s*(.*?)\s*$/i;
const RENDER_FIX =
  "Add the line `Prod render: byte-identical` to the PR body, once `kore platform render --offline` writes the same prod bytes at the merge base and at the head.";

export type StagedRelease = { ok: true } | { ok: false; reason: string };

const lines = (body: string, line: RegExp): string[] =>
  body
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
    .flatMap((text) => {
      const match = line.exec(text);
      return match?.[1] === undefined ? [] : [match[1].replace(/^`|`$/g, "")];
    });

function pathsOf(files: readonly ChangedFile[]): string[] {
  return [
    ...new Set(files.flatMap((file) => [file.path, file.previousPath])),
  ].filter((path) => path !== "");
}

function diffFault(files: readonly ChangedFile[]): string | undefined {
  const paths = pathsOf(files);
  if (paths.length === 0) {
    return "the diff changes no file. Staged-release needs one release file under infra/environments/nonprod/services, such as infra/environments/nonprod/services/<app>.release.json.";
  }
  const others = paths.filter((path) => !RELEASE_FILE.test(path));
  if (others.length > 0) {
    return `the diff changes ${others.join(", ")}, which is not a release file under infra/environments/nonprod/services. Remove it from the diff, or declare the safety pattern that fits it.`;
  }
  return paths.length > 1
    ? `the diff changes ${paths.length} release files; staged-release allows exactly one. Split the bumps into one pull request each.`
    : undefined;
}

function bodyFault(body: string, release: string): string | undefined {
  const renders = lines(body, RENDER_LINE);
  if (renders.length !== 1 || renders[0] !== "byte-identical") {
    return `the body has no prod render that is byte-identical. ${RENDER_FIX}`;
  }
  const reverts = lines(body, REVERT_LINE);
  return reverts.length === 1 && reverts[0] === release
    ? undefined
    : `the body names no revert. Add the line \`Revert: ${release}\` to the PR body, so the previous release file is the revert.`;
}

export function stagedReleaseCheck(
  files: readonly ChangedFile[],
  body: string,
): StagedRelease {
  const diff = diffFault(files);
  if (diff !== undefined) {
    return { ok: false, reason: diff };
  }
  const release = pathsOf(files)[0] ?? "";
  const fault = bodyFault(body, release);
  return fault === undefined ? { ok: true } : { ok: false, reason: fault };
}
