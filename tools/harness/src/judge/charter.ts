import { readSender } from "../sender/index.js";
import { current, type Check, type PrView } from "./checks.js";
import type { ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import type { Api } from "./manifest-source.js";

const CHARTER_PATHS: readonly RegExp[] = [
  /^docs\/(?:.*\/)?decisions\/0215-[^/]*\.md$/,
  /^tools\/harness\/src\/decision\/reserved\.ts$/,
  /^tools\/harness\/src\/goal\//,
  /^tools\/harness\/src\/cli\/flow-scorecard-reads\.ts$/,
  /^tools\/harness\/src\/judge\/charter(?:-flag|-gather)?\.ts$/,
];

const AGENTS = "AGENTS.md";
const APPROVAL = /^approve charter\s*$/im;
const AGENT_TAG = /^\s*(?:<hc |\[herdr:|\[orchestrator\])/;
const RAW = ["api", "-H", "Accept: application/vnd.github.raw"] as const;

export interface CharterRead {
  readonly api: Api;
  readonly gh: (args: string[]) => Promise<string>;
  readonly repo: string;
  readonly owner: string;
  readonly files: readonly ChangedFile[];
  readonly view: PrView;
}

const safetyOf = (text: string): string =>
  /^## Safety$[\s\S]*?(?=^## |(?![\s\S]))/m.exec(text)?.[0].trim() ?? "";

async function safetyChanged(
  { api, repo, view }: CharterRead,
  file: ChangedFile,
): Promise<boolean> {
  if (file.deleted || file.path !== file.previousPath) {
    return true;
  }
  const mergeBase = (
    await api([
      "api",
      `repos/${repo}/compare/${view.baseSha}...${view.headSha}`,
      "--jq",
      ".merge_base_commit.sha",
    ])
  ).trim();
  const at = (ref: string) =>
    api([...RAW, `repos/${repo}/contents/${AGENTS}?ref=${ref}`]);
  return safetyOf(await at(mergeBase)) !== safetyOf(await at(view.headSha));
}

async function protectedIn(read: CharterRead): Promise<string[]> {
  const found = new Set<string>();
  for (const file of read.files) {
    for (const path of [file.previousPath, file.path]) {
      if (CHARTER_PATHS.some((pattern) => pattern.test(path))) {
        found.add(path);
      }
    }
    if (
      [file.previousPath, file.path].includes(AGENTS) &&
      (await safetyChanged(read, file))
    ) {
      found.add(`${AGENTS} (Safety)`);
    }
  }
  return [...found];
}

const commentedApproval = ({ view, owner }: CharterRead): boolean =>
  view.comments.some(
    (comment) =>
      comment.author === owner &&
      readSender(comment.body) === undefined &&
      !AGENT_TAG.test(comment.body) &&
      APPROVAL.test(comment.body) &&
      current(view, comment),
  );

interface Review {
  readonly author?: { readonly login?: string };
  readonly state?: string;
  readonly commit?: { readonly oid?: string };
}

function reviewsIn(stdout: string): readonly Review[] {
  try {
    const { reviews } = JSON.parse(stdout) as { reviews?: unknown };
    if (Array.isArray(reviews)) {
      return reviews as Review[];
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
  }
  throw new JudgeError(
    "gh returned unreadable reviews, so the owner's review of a charter file cannot be checked. Check `gh auth status`, then rerun `harness judge precheck <pr>`.",
  );
}

async function reviewedApproval({
  gh,
  owner,
  view,
}: CharterRead): Promise<boolean> {
  const decisive = reviewsIn(await gh(["pr", "view", "--json", "reviews"]))
    .filter(
      (r) =>
        r.author?.login === owner &&
        (r.state === "APPROVED" || r.state === "CHANGES_REQUESTED"),
    )
    .at(-1);
  return (
    decisive?.state === "APPROVED" && decisive.commit?.oid === view.headSha
  );
}

export async function charterReview(read: CharterRead): Promise<Check> {
  const files = await protectedIn(read);
  if (
    files.length === 0 ||
    commentedApproval(read) ||
    (await reviewedApproval(read))
  ) {
    return { result: "pass" };
  }
  return {
    result: "fail",
    detail: `${files.join(", ")} is protected by the owner charter (ADR 0215) and needs the owner's review: ${read.owner} approves head ${read.view.headSha.slice(0, 7)} with an APPROVED review, or an untagged comment with the line \`approve charter\``,
  };
}
