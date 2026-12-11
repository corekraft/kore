export const platformWorkflowSubjectPrefix =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@";

const exactSha = /^[0-9a-f]{40}$/;

export function platformSubjectError(subject: unknown): string | undefined {
  if (typeof subject !== "string") {
    return "platform workflow subject must be text: https://github.com/corekraft/kore/.github/workflows/app-images.yml@<40-character commit SHA>";
  }
  const at = subject.indexOf("@");
  const prefix = at === -1 ? subject : subject.slice(0, at + 1);
  const ref = at === -1 ? "" : subject.slice(at + 1);
  if (!subject.startsWith(platformWorkflowSubjectPrefix)) {
    if (
      prefix.startsWith("https://github.com/") &&
      !prefix.startsWith("https://github.com/corekraft/kore/") &&
      prefix.includes("/.github/workflows/")
    ) {
      return `platform workflow subject ${subject} must name this repository: corekraft/kore; another repository's workflow is never trusted`;
    }
    return `platform workflow subject ${subject} must be https://github.com/corekraft/kore/.github/workflows/app-images.yml@<40-character commit SHA>`;
  }
  if (ref.includes("*")) {
    return `platform workflow subject ${subject} has a wildcard; list the exact 40-character commit SHA of one platform release`;
  }
  if (/[\\^$+?()[\]{}|]/.test(ref)) {
    return `platform workflow subject ${subject} looks like a regular expression; list the exact 40-character commit SHA of one platform release`;
  }
  if (ref.startsWith("refs/heads/")) {
    return `platform workflow subject ${subject} is a branch ref; a branch can move, so list the exact 40-character commit SHA of one platform release`;
  }
  if (ref.startsWith("refs/")) {
    return `platform workflow subject ${subject} is a git ref (branch or tag); a ref can move, so list the exact 40-character commit SHA of one platform release`;
  }
  if (!exactSha.test(ref)) {
    return `platform workflow subject ${subject} must be exactly 40 lowercase hex characters; got ${ref}`;
  }
  return undefined;
}
