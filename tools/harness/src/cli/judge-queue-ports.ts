import {
  JudgeError,
  parseCandidates,
  type Candidate,
  type QueuePorts,
} from "../judge/index.js";
import type { CliDeps } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { hcMessage, terminalsFor } from "../session/index.js";

type Deps = Pick<CliDeps, "runner" | "env">;

const RERUN = "Rerun `harness judge queue`.";

async function gh(deps: Deps, root: string, args: string[]): Promise<string> {
  const done = await deps.runner.run("gh", args, { cwd: root });
  if (done.code !== 0) {
    throw new JudgeError(
      `gh ${args.slice(0, 2).join(" ")} failed: ${done.stderr.trim() || "no output"}. Check \`gh auth status\`. ${RERUN}`,
    );
  }
  return done.stdout;
}

async function openHeads(deps: Deps, root: string, repo: string) {
  const text = await gh(deps, root, [
    "pr",
    "list",
    "--repo",
    repo,
    "--label",
    "judge-ready",
    "--state",
    "open",
    "--json",
    "number,headRefOid",
    "--limit",
    "200",
  ]);
  const listed = parseCandidates(repo, text);
  if (listed === undefined) {
    throw new JudgeError(
      `gh returned unreadable pull requests for ${repo}. ${RERUN}`,
    );
  }
  return listed;
}

async function commentBodies(
  deps: Deps,
  root: string,
  { repo, number }: Candidate,
): Promise<string[]> {
  const text = await gh(deps, root, [
    "pr",
    "view",
    String(number),
    "--repo",
    repo,
    "--json",
    "comments",
  ]);
  try {
    const view = JSON.parse(text) as { comments: { body: string }[] };
    return view.comments.map((comment) => comment.body);
  } catch {
    throw new JudgeError(
      `gh returned unreadable comments for ${repo}#${number}. ${RERUN}`,
    );
  }
}

async function postHold(
  deps: Deps,
  root: string,
  { repo, number }: Candidate,
  text: string,
): Promise<void> {
  const signed = signedBody(deps.env, "judge queue", text);
  if ("error" in signed) {
    throw new JudgeError(signed.error);
  }
  await gh(deps, root, [
    "pr",
    "comment",
    String(number),
    "--repo",
    repo,
    "--body",
    signed.body,
  ]);
}

async function liveJudges(deps: Deps): Promise<number> {
  const listed = await terminalsFor(deps).list({ labels: { role: "judge" } });
  if ("error" in listed) {
    throw new JudgeError(hcMessage(listed));
  }
  return listed.filter((terminal) => terminal.state === "live").length;
}

export function queuePorts(deps: Deps, root: string): QueuePorts {
  return {
    openHeads: (repo) => openHeads(deps, root, repo),
    liveJudges: () => liveJudges(deps),
    commentBodies: (candidate) => commentBodies(deps, root, candidate),
    postHold: (candidate, text) => postHold(deps, root, candidate, text),
  };
}
