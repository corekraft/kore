import type { ChangedFile } from "./diff.js";
import type { Hints } from "./hints.js";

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
  const unmoved = files.filter(
    (file) => file.status !== "modified" || file.deleted,
  );
  if (unmoved.length > 0) {
    return `the release file ${unmoved[0]?.path} is added, deleted, copied or renamed; staged-release needs a bump of a release file that exists at the merge base, so its previous file can be the revert. Change the existing release file in place, or declare the safety pattern that fits the diff.`;
  }
  return paths.length > 1
    ? `the diff changes ${paths.length} release files; staged-release allows exactly one. Split the bumps into one pull request each.`
    : undefined;
}

const found = (values: string[]): string =>
  values.map((value) => `"${value}"`).join(" and ");

function renderFault(renders: string[]): string | undefined {
  if (renders.length === 1 && renders[0] === "byte-identical") {
    return undefined;
  }
  if (renders.length === 0) {
    return `the body has no prod render that is byte-identical. ${RENDER_FIX}`;
  }
  if (renders.length === 1) {
    return `the body's prod render line says "${renders[0]}". Replace that line with \`Prod render: byte-identical\`, once \`kore platform render --offline\` writes the same prod bytes at the merge base and at the head.`;
  }
  return `the body has ${renders.length} prod render lines. Keep exactly one \`Prod render: byte-identical\` line, and replace the others. The values found are ${found(renders)}.`;
}

function revertFault(reverts: string[], release: string): string | undefined {
  if (reverts.length === 1 && reverts[0] === release) {
    return undefined;
  }
  if (reverts.length === 0) {
    return `the body names no revert. Add the line \`Revert: ${release}\` to the PR body, so the previous release file is the revert.`;
  }
  if (reverts.length === 1) {
    return `the body's revert line says "${reverts[0]}". Replace that line with \`Revert: ${release}\`, so the previous release file is the revert.`;
  }
  return `the body has ${reverts.length} revert lines. Keep exactly one \`Revert: ${release}\` line, and replace the others. The values found are ${found(reverts)}.`;
}

function bodyFault(body: string, release: string): string | undefined {
  return (
    renderFault(lines(body, RENDER_LINE)) ??
    revertFault(lines(body, REVERT_LINE), release)
  );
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

export function stagedReleaseMismatch(hints: Hints): string | undefined {
  const read = hints["stagedRelease"] as
    { ok: true } | { ok: false; reason: string } | undefined;
  if (read?.ok === true) {
    return undefined;
  }
  return read === undefined
    ? "staged-release, but the judge read no release check for this body. Rerun the precheck. If it is still missing, open an issue for the harness with the pull request number"
    : `staged-release, but ${read.reason}`;
}
