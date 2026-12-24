import { renderWriterMarker } from "../decision/index.js";
import {
  CHALLENGE_VERDICTS,
  challengeMarker,
  changeWriters,
  JudgeError,
  LIGHT_PATH_FLAG,
  LOOP_SELF_CHANGE_FLAG,
  lightPathOn,
  loopSelfChangeOn,
  readAuthors,
  readChangeCommits,
  readPr,
  type ChallengeVerdict,
  type PrView,
  bodyAuthorTrusted,
  trustOf,
  trustedPrComments,
  type JudgeTrust,
} from "../judge/index.js";
import {
  bundleMainRoot,
  modelFamilyOf,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import {
  MODEL_VARIABLE,
  NAME_VARIABLE,
  ROLE_VARIABLE,
  signedBody,
} from "../sender/index.js";
import { challengeHelp } from "./judge-challenge-help.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";
import { readTextOption } from "./text-option.js";

const USAGE =
  'Run `harness judge challenge <pr> --verdict agree|disagree --reason "<why>"`.';
const CHALLENGER = "challenger";

async function requireFlag(context: CommandContext): Promise<void> {
  const main = await bundleMainRoot(context.deps);
  if (main === undefined) {
    throw new JudgeError(
      "Cannot find the main checkout from the harness bundle's location, so the flag cannot be read. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  const { fs } = context.deps;
  if (!(await loopSelfChangeOn(fs, main)) && !(await lightPathOn(fs, main))) {
    throw new JudgeError(
      `The ${LOOP_SELF_CHANGE_FLAG} and ${LIGHT_PATH_FLAG} flags are both off in the local overlay, so no verdict was posted. Turn one on after its recorded outcome with harness flag activate.`,
    );
  }
}

function challengerOf({ deps }: CommandContext) {
  const role = deps.env[ROLE_VARIABLE] ?? "";
  const session = deps.env[NAME_VARIABLE] ?? "";
  const model = deps.env[MODEL_VARIABLE] ?? "";
  if (role !== CHALLENGER) {
    throw new JudgeError(
      `Only a ${CHALLENGER} session gives this verdict, and ${ROLE_VARIABLE} is "${role}". Spawn one with \`harness session spawn\`, then rerun.`,
    );
  }
  if (session === "" || model === "") {
    throw new JudgeError(
      `${NAME_VARIABLE} or ${MODEL_VARIABLE} is not set, so the verdict cannot name its session and model. Spawn the challenger with \`harness session spawn\`, then rerun.`,
    );
  }
  return { role, session, model };
}

function verdictOf({ options }: CommandContext): ChallengeVerdict {
  const found = CHALLENGE_VERDICTS.find((v) => v === options["verdict"]);
  if (found === undefined) {
    throw new JudgeError(`--verdict must be agree or disagree. ${USAGE}`);
  }
  return found;
}

async function reasonOf(context: CommandContext): Promise<string> {
  const { deps, options } = context;
  const read = await readTextOption(
    { name: "reason", value: "<why>", noun: "reason", rerun: USAGE },
    { inline: options["reason"], file: options["reason-file"] },
    { fs: deps.fs, cwd: deps.cwd },
  );
  if ("error" in read) {
    throw new JudgeError(read.error);
  }
  const reason = read.text.trim();
  if (reason === "" || reason.includes("<!--")) {
    throw new JudgeError(
      `A verdict needs a reason in plain text, with no HTML comment. ${USAGE}`,
    );
  }
  return reason;
}

interface Posting {
  readonly pr: number;
  readonly root: string;
  readonly repo: string;
  readonly view: PrView;
  readonly challenger: ReturnType<typeof challengerOf>;
  readonly verdict: ChallengeVerdict;
  readonly reason: string;
  readonly covers: readonly string[];
  readonly trust: JudgeTrust;
}

async function postVerdict(
  { deps, json }: CommandContext,
  { pr, root, repo, view, challenger, verdict, reason, covers, trust }: Posting,
): Promise<void> {
  const say = (posted: boolean, text: string) =>
    deps.stdout(
      json
        ? `${JSON.stringify({ pr, verdict, head: view.headSha, posted })}\n`
        : `PR #${pr}: ${text}\n`,
    );
  const writer = renderWriterMarker(challenger);
  const marker = challengeMarker(verdict, view.headSha);
  const mine = trustedPrComments(view.comments, trust)
    .filter((c) => c.body.includes(writer))
    .at(-1);
  if (mine?.body.includes(marker) === true) {
    say(false, "this verdict is already posted");
    return;
  }
  const signed = signedBody(
    deps.env,
    "judge challenge",
    [
      writer,
      marker,
      `Covers the author models: ${covers.join(", ")}.`,
      reason,
    ].join("\n"),
  );
  if ("error" in signed) {
    throw new JudgeError(signed.error);
  }
  const done = await deps.runner.run(
    "gh",
    ["pr", "comment", String(pr), "--repo", repo, "--body", signed.body],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh pr comment failed for PR #${pr}: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun.`,
    );
  }
  say(true, `posted ${verdict} for head ${view.headSha.slice(0, 8)}`);
}

function coversOf(
  pr: number,
  challenger: ReturnType<typeof challengerOf>,
  authors: readonly { readonly session: string }[],
  models: readonly string[],
): string[] {
  if (authors.some((author) => author.session === challenger.session)) {
    throw new JudgeError(
      `PR #${pr} was written in part by session ${challenger.session}, so its verdict must come from another session. Spawn a new challenger with \`harness session spawn --model\`, then rerun.`,
    );
  }
  const covers = models.filter(
    (model) => modelFamilyOf(model) !== modelFamilyOf(challenger.model),
  );
  if (covers.length === 0) {
    throw new JudgeError(
      `PR #${pr} was written only in the model family of ${challenger.model}, so a challenger on ${challenger.model} covers none of it. Spawn a challenger on a model in another model family with \`harness session spawn --model\`, then rerun.`,
    );
  }
  return covers;
}

async function runChallenge(context: CommandContext): Promise<number> {
  const { deps } = context;
  try {
    const pr = prNumber(context.operand, USAGE);
    await requireFlag(context);
    const challenger = challengerOf(context);
    const verdict = verdictOf(context);
    const reason = await reasonOf(context);
    const root = await deps.root();
    const repo = await repoOf(context);
    const view = await readPr(context, root, repo, pr);
    const trust = await trustOf(deps.fs, root);
    const named = readAuthors(view.body);
    const authors = bodyAuthorTrusted(view.author, trust) ? named : [];
    if (authors.length === 0) {
      const untrusted =
        named.length > 0
          ? "the author of this pull request is not a trusted account (marker-known-authors), so its author marker does not count. "
          : "";
      throw new JudgeError(
        `${untrusted}PR #${pr} names no author model, so no verdict can be checked against it. Its author closes it and opens it again with \`harness pr open\` from a spawned session while the light-path flag is on. With light-path off, the author opens it with \`harness pr open --idea <n>\` naming a harness idea, from a spawned session while loop-self-change is on.`,
      );
    }
    const commits = await readChangeCommits(deps.runner, { root, repo, pr });
    const writers = changeWriters(authors, commits);
    if ("unknown" in writers) {
      throw new JudgeError(`PR #${pr} cannot be checked: ${writers.unknown}`);
    }
    const covers = coversOf(pr, challenger, authors, writers.models);
    await postVerdict(context, {
      pr,
      root,
      repo,
      view,
      challenger,
      verdict,
      reason,
      covers,
      trust,
    });
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

export const challengeCommands: Record<string, Command> = {
  challenge: {
    summary:
      "give the challenger's verdict on a self-change PR, covering each writer model other than the challenger's own",
    operand: "pr",
    options: { verdict: "string", reason: "string", "reason-file": "string" },
    help: challengeHelp,
    run: runChallenge,
  },
};
