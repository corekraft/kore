import { readSender } from "../sender/index.js";
import type { Check, PrView } from "./checks.js";
import type { ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import type { Api } from "./manifest-source.js";
import { NAMED_HEAD } from "./review-verdict.js";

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
  readonly pr: number;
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

const fromAgent = (body: string): boolean =>
  readSender(body) !== undefined || AGENT_TAG.test(body);

function namesHead(body: string, head: string): boolean {
  const named = NAMED_HEAD.exec(body)?.[1]?.toLowerCase();
  return named !== undefined && head.toLowerCase().startsWith(named);
}

const commentedAt = ({ view, owner }: CharterRead): string | undefined =>
  view.comments
    .filter(
      ({ author, body }) =>
        author === owner &&
        !fromAgent(body) &&
        APPROVAL.test(body) &&
        namesHead(body, view.headSha),
    )
    .map((comment) => comment.createdAt)
    .sort()
    .at(-1);

interface Review {
  readonly author?: { readonly login?: string | null } | null;
  readonly state?: string | null;
  readonly body?: string | null;
  readonly submittedAt?: string | null;
  readonly commit?: { readonly oid?: string | null } | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const absentOr = (value: unknown, is: (given: unknown) => boolean): boolean =>
  value === undefined || value === null || is(value);

const isText = (value: unknown): boolean => typeof value === "string";

const holds = (key: string) => (value: unknown) =>
  isRecord(value) && absentOr(value[key], isText);

const isReview = (value: unknown): value is Review =>
  isRecord(value) &&
  ["state", "body", "submittedAt"].every((key) =>
    absentOr(value[key], isText),
  ) &&
  absentOr(value["author"], holds("login")) &&
  absentOr(value["commit"], holds("oid"));

function reviewsIn(stdout: string): readonly Review[] {
  try {
    const parsed: unknown = JSON.parse(stdout);
    const reviews = isRecord(parsed) ? parsed["reviews"] : undefined;
    if (Array.isArray(reviews) && reviews.every(isReview)) {
      return reviews;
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

async function ownerApproved(read: CharterRead): Promise<boolean> {
  const { gh, owner, pr, view } = read;
  const decisive = reviewsIn(
    await gh(["pr", "view", String(pr), "--json", "reviews"]),
  )
    .filter(
      (r) =>
        r.author?.login === owner &&
        !fromAgent(r.body ?? "") &&
        (r.state === "APPROVED" || r.state === "CHANGES_REQUESTED"),
    )
    .at(-1);
  const commented = commentedAt(read);
  if (decisive?.state === "CHANGES_REQUESTED") {
    return commented !== undefined && commented > (decisive.submittedAt ?? "");
  }
  return commented !== undefined || decisive?.commit?.oid === view.headSha;
}

export async function charterReview(read: CharterRead): Promise<Check> {
  const files = await protectedIn(read);
  if (files.length === 0 || (await ownerApproved(read))) {
    return { result: "pass" };
  }
  return {
    result: "fail",
    detail: `${files.join(", ")} is protected by the owner charter (ADR 0215) and needs the owner's review: ${read.owner} approves head ${read.view.headSha.slice(0, 7)} with an APPROVED review, or an untagged comment with the line \`approve charter\` that names \`head ${read.view.headSha.slice(0, 7)}\``,
  };
}
