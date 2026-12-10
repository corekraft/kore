import {
  HostUpdateReadError,
  JUDGE_APP,
  MAIN_BRANCH,
  readRolloutVerdict,
  type RolloutCommitVerdict,
  type RolloutVerdict,
} from "../host-update/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";

const ACCEPTED = 0;
const HELD = 1;
const REFUSED = 2;

const MISSING_FLAGS =
  "harness host rollout needs --since, --release and --host-applied.";

function refuse({ json, deps }: CommandContext, message: string): number {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return REFUSED;
}

function commitLine(commit: RolloutCommitVerdict): string {
  if (commit.verdict === "hold") {
    return `held ${commit.sha}: ${commit.reasons.join("; ")}\n`;
  }
  if (commit.verdict === "accept") {
    return `accepted ${commit.sha}\n`;
  }
  return `skipped ${commit.sha}\n`;
}

function verdictLine(report: RolloutVerdict): string {
  if (report.verdict === "hold") {
    return "Rollout verdict: hold. The rollout applies nothing from this range.\n";
  }
  if (report.verdict === "accept") {
    return `Rollout verdict: accept. The rollout can apply ${report.head ?? "none"}.\n`;
  }
  return "Rollout verdict: skip. No commit starts a rollout.\n";
}

export function rolloutReport(report: RolloutVerdict): string {
  return `${report.commits.map(commitLine).join("")}${verdictLine(report)}`;
}

const rolloutHelp: CommandHelp = {
  purpose:
    "Judges each commit of main after --since against the holds of the rollout timer, and names each held commit with its reasons. It does not judge the image-signer hold; the rollout's platform up run refuses a signer that the image policy does not admit.",
  when: "To see why the rollout timer holds a range, or what it can apply.",
  whenNot: "To change the cluster. This command only reports.",
  flags: {
    since: "the last applied commit; judge the commits after it. Required.",
    release: "the tag of the newest release, as vX.Y.Z. Required.",
    "host-applied": "the full commit id that the host layer has. Required.",
    main: `the ref of main to read, origin/${MAIN_BRANCH} by default. The command fetches nothing.`,
    judge: `the login of the app that merges for the judge, ${JUDGE_APP} by default`,
  },
  examples: [
    {
      command:
        "harness host rollout --since <applied> --release <tag> --host-applied <sha>",
      shows: "each commit with its verdict",
    },
  ],
  exits: [
    { code: 0, meaning: "the verdict is accept or skip" },
    { code: 1, meaning: "the verdict is hold" },
    { code: 2, meaning: "a missing flag or a failed read" },
  ],
  effects: {
    kind: "read-only",
    detail: "reads git history and GitHub; changes nothing and reaches no host",
  },
  seeAlso: [],
};

export const rollout: Command = {
  summary:
    "report which commits of main an unattended rollout of kore-vps holds",
  options: {
    since: "string",
    release: "string",
    "host-applied": "string",
    main: "string",
    judge: "string",
  },
  help: rolloutHelp,
  async run(context) {
    const { deps, options, json } = context;
    const since = options["since"];
    const release = options["release"];
    const hostApplied = options["host-applied"];
    if (
      typeof since !== "string" ||
      typeof release !== "string" ||
      typeof hostApplied !== "string"
    ) {
      return refuse(context, MISSING_FLAGS);
    }
    const main =
      typeof options["main"] === "string"
        ? options["main"]
        : `origin/${MAIN_BRANCH}`;
    const judge =
      typeof options["judge"] === "string" ? options["judge"] : JUDGE_APP;
    let report;
    try {
      report = await readRolloutVerdict(deps.runner, await deps.root(), {
        main,
        since,
        release,
        hostApplied,
        judge,
      });
    } catch (error) {
      if (error instanceof HostUpdateReadError) {
        return refuse(context, error.message);
      }
      throw error;
    }
    deps.stdout(json ? `${JSON.stringify(report)}\n` : rolloutReport(report));
    return report.verdict === "hold" ? HELD : ACCEPTED;
  },
};
