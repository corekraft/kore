import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  ReleaseClosingWordsError,
  githubReleasePullRequests,
  removeClosingWords,
} from "./release-closing-words.ts";

const execFileAsync = promisify(execFile);

async function runGh(args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("gh", args, {
      maxBuffer: 64 * 1024 * 1024,
    });
    return String(stdout);
  } catch (error) {
    const failure = error as { stderr?: string; message: string };
    throw new Error(
      `gh ${args.slice(0, 4).join(" ")} failed: ${failure.stderr?.trim() || failure.message}`,
    );
  }
}

function releasePullNumber(released: string | undefined): number | undefined {
  if (!released) {
    return undefined;
  }
  const pull = JSON.parse(released) as { number?: unknown };
  if (typeof pull.number !== "number") {
    throw new ReleaseClosingWordsError(
      `RELEASE_PR holds ${released}, which names no pull request number. The release-please step output pr must be the JSON of the pull request it wrote. Re-run the release-please job.`,
    );
  }
  return pull.number;
}

async function main(): Promise<void> {
  const repository = process.env.GITHUB_REPOSITORY;
  if (!repository) {
    throw new ReleaseClosingWordsError(
      "GITHUB_REPOSITORY is not set. GitHub Actions sets it to owner/repo; run this step there.",
    );
  }
  const edited = await removeClosingWords(
    githubReleasePullRequests(repository, runGh),
    releasePullNumber(process.env.RELEASE_PR),
  );
  console.log(
    `Removed the closing words from ${edited.length} release pull request(s).`,
  );
  for (const pull of edited) {
    console.log(`[${pull.title}](${pull.url})`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
