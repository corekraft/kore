import { randomBytes } from "node:crypto";

const commitPattern = /^[0-9a-f]{40}$/;
const shortCommitLength = 12;

export function newRunName(
  commit: string,
  randomPart: () => string = () => randomBytes(3).toString("hex"),
): string {
  if (!commitPattern.test(commit)) {
    throw new Error(
      `A run needs a full commit of 40 lowercase hex characters, not "${commit}". Run \`git rev-parse HEAD\` to print it.`,
    );
  }
  return `lanes-proof-${commit.slice(0, shortCommitLength)}-${randomPart()}`;
}
