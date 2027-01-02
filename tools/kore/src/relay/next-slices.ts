import { execFile } from "node:child_process";

const REPO = "corekraft/kore";
const APP_LOGINS = [
  "kore-writer[bot]",
  "kore-reviewer[bot]",
  "kore-judge[bot]",
  "kore-orchestrator[bot]",
];

export type GhRunner = (args: readonly string[]) => Promise<string>;

export interface NextSlicesOptions {
  owner: string;
  gh?: GhRunner;
}

export interface Slice {
  number: number;
  title: string;
}

export interface Author {
  login: string;
  type: string;
}

interface SubIssue {
  number: number;
  title: string;
  state: string;
  user: Author;
}

interface Blocker {
  number: number;
  state: string;
}

export async function nextSlices(
  parent: number,
  options: NextSlicesOptions,
): Promise<Slice[]> {
  const gh = options.gh ?? runGh;
  const subIssues = await readList<SubIssue>(gh, {
    endpoint: `repos/${REPO}/issues/${parent}/sub_issues`,
    failure: `Could not read the sub-issues of issue ${parent}.`,
  });
  const trustedOpen = subIssues
    .filter(
      (slice) => slice.state === "open" && isTrusted(slice.user, options.owner),
    )
    .sort((a, b) => a.number - b.number);
  const free: Slice[] = [];
  for (const slice of trustedOpen) {
    const blockers = await readList<Blocker>(gh, {
      endpoint: `repos/${REPO}/issues/${slice.number}/dependencies/blocked_by`,
      failure: `Could not read the blockers of issue ${slice.number}, "${slice.title}".`,
    });
    if (!blockers.some((blocker) => blocker.state === "open")) {
      free.push({ number: slice.number, title: slice.title });
    }
  }
  return free;
}

export function isTrusted(author: Author, owner: string): boolean {
  if (author.type === "User") {
    return author.login.toLowerCase() === owner.toLowerCase();
  }
  if (author.type === "Bot") {
    return APP_LOGINS.includes(author.login);
  }
  return false;
}

async function readList<T>(
  gh: GhRunner,
  read: { endpoint: string; failure: string },
): Promise<T[]> {
  const command = `gh api ${read.endpoint}`;
  let answer: string;
  try {
    answer = await gh(["api", `${read.endpoint}?per_page=100`]);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${read.failure} ${reason}. Run \`${command}\` to see the error, fix that cause, then run again.`,
      { cause: error },
    );
  }
  const parsed = parseJson(answer);
  if (!Array.isArray(parsed)) {
    throw new Error(
      `${read.failure} The answer is not a list. Run \`${command}\` to see the answer, fix the cause that it shows, then run again.`,
    );
  }
  return parsed as T[];
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function runGh(args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "gh",
      [...args],
      { maxBuffer: 16 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          reject(error);
        } else {
          resolve(stdout);
        }
      },
    );
  });
}
