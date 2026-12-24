import {
  GuardrailActivate,
  GuardrailError,
  INVENTORY_PATH,
  denyList,
  parseInventory,
  settingsWithDeny,
  type ActivatePorts,
  type ActivateResult,
  type IssueComment,
} from "../guardrail/index.js";
import { IdeaError, IdeaRepository } from "../idea/index.js";
import { JudgeError } from "../judge/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import {
  MARKER_AUTHORS_HELP,
  issueNumberOf,
  trustedIssueComments,
} from "./marker-author-reads.js";
import { repoOf } from "./judge-shared.js";
import { openLedger, type Opened } from "./ledger-commands.js";
import { markerTrustFor, ownerLogin } from "./poll-helpers.js";

type Ledger = Extract<Opened, { ledger: unknown }>["ledger"];

const FAILED = 1;
const USAGE = 2;
const SETTINGS_PATH = ".claude/settings.json";

const FORM =
  "harness guardrail activate <rule> --to enforce|audit|removed --idea <number> [--ledger]";

function flag(options: CommandContext["options"], key: string) {
  const value = options[key];
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

function ghFailure(
  verb: string,
  issue: string,
  stderr: string,
): GuardrailError {
  return new GuardrailError(
    `gh issue ${verb} failed for issue #${issue}: ${stderr.trim()}. Check \`gh auth status\` and the issue number, then rerun the same command.`,
  );
}

interface View {
  comments?: {
    body?: string;
    createdAt?: string;
    author?: { login?: string };
    url?: string;
  }[];
  labels?: { name?: string }[];
}

function trustedCommentsOf(
  context: CommandContext,
  repo: string,
  trust: Parameters<typeof trustedIssueComments>[3],
) {
  return async (issue: string): Promise<IssueComment[]> => {
    const number = issueNumberOf(issue);
    if ("error" in number) {
      throw new GuardrailError(number.error);
    }
    const read = await trustedIssueComments(context, repo, number.value, trust);
    if ("error" in read) {
      throw new GuardrailError(read.error);
    }
    return read.value.map((c) => ({
      body: c.body,
      createdAt: c.createdAt,
      author: c.login,
      url: c.url,
    }));
  };
}

function ghPorts({ deps }: CommandContext, root: string, repo: string) {
  const view = async (issue: string): Promise<View> => {
    const done = await deps.runner.run(
      "gh",
      ["issue", "view", issue, "--repo", repo, "--json", "comments,labels"],
      { cwd: root },
    );
    if (done.code !== 0) {
      throw ghFailure("view", issue, done.stderr);
    }
    return JSON.parse(done.stdout) as View;
  };
  return {
    async comments(issue: string): Promise<IssueComment[]> {
      return ((await view(issue)).comments ?? []).map((c) => ({
        body: c.body ?? "",
        createdAt: c.createdAt ?? "",
        author: c.author?.login ?? "",
        ...(c.url === undefined ? {} : { url: c.url }),
      }));
    },
    async labels(issue: string): Promise<string[]> {
      return ((await view(issue)).labels ?? []).map((l) => l.name ?? "");
    },
    async comment(issue: string, body: string): Promise<string> {
      const done = await deps.runner.run(
        "gh",
        ["issue", "comment", issue, "--repo", repo, "--body", body],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw ghFailure("comment", issue, done.stderr);
      }
      return done.stdout.trim();
    },
  };
}

function filePorts(
  { deps }: CommandContext,
  root: string,
  ledger: Ledger,
): Pick<
  ActivatePorts,
  "writeInventory" | "syncDeny" | "recordEvent" | "recordWarning"
> {
  const record = async (
    kind: "guardrail.activated" | "guardrail.approval-warned",
    label: string,
    idea: string,
  ) => {
    const written = await ledger.record({
      source: "claude",
      kind,
      occurredAt: deps.clock.now().toISOString(),
      idea,
      label,
    });
    return written.ok
      ? { ok: true as const }
      : { ok: false as const, message: written.message };
  };
  return {
    writeInventory: (text) =>
      deps.fs.writeFile(`${root}/${INVENTORY_PATH}`, text),
    syncDeny: async (inventory) => {
      const path = `${root}/${SETTINGS_PATH}`;
      await deps.fs.writeFile(
        path,
        settingsWithDeny(await deps.fs.readFile(path), denyList(inventory)),
      );
    },
    recordEvent: (label, idea) => record("guardrail.activated", label, idea),
    recordWarning: (label, idea) =>
      record("guardrail.approval-warned", label, idea),
  };
}

async function activateMode(context: CommandContext): Promise<number> {
  const { deps, options, operand } = context;
  const missing = [
    operand === undefined ? "<rule>" : undefined,
    ...["to", "idea"].map((key) =>
      flag(options, key) === undefined ? `--${key}` : undefined,
    ),
  ].filter((name) => name !== undefined);
  if (missing.length > 0) {
    return fail(
      context,
      `Missing ${missing.join(", ")}; run \`${FORM}\`.`,
      USAGE,
    );
  }
  const root = await deps.root();
  const opened = await openLedger(context);
  if ("error" in opened) {
    return fail(context, opened.error, FAILED);
  }
  const { ledger } = opened;
  const repo = await repoOf(context);
  const owner = await ownerLogin(context, repo);
  if (typeof owner !== "string") {
    return fail(context, owner.error, FAILED);
  }
  const trust = await markerTrustFor(context);
  if ("error" in trust) {
    return fail(context, trust.error, FAILED);
  }
  const inventoryText = await deps.fs.readFile(`${root}/${INVENTORY_PATH}`);
  const ports: ActivatePorts = {
    inventory: parseInventory(inventoryText),
    inventoryText,
    idea: await new IdeaRepository(deps.fs, deps.clock, root).get(
      flag(options, "idea") ?? "",
    ),
    approvers: [owner],
    events: async () =>
      (await ledger.list({ kind: "guardrail.requested" })).events,
    ...filePorts(context, root, ledger),
    ...ghPorts(context, root, repo),
    ...(trust.value === undefined
      ? {}
      : { comments: trustedCommentsOf(context, repo, trust.value) }),
  };
  const done = await new GuardrailActivate(ports).activate({
    rule: operand ?? "",
    to: flag(options, "to") ?? "",
  });
  return report(context, done);
}

function report({ deps, json }: CommandContext, done: ActivateResult): number {
  if (json) {
    deps.stdout(`${JSON.stringify(done)}\n`);
  }
  if (!done.activated) {
    deps.stderr(`${done.reason ?? "Refused."} The mode is unchanged.\n`);
    return FAILED;
  }
  if (done.warning !== undefined) {
    deps.stderr(`Warning: ${done.warning}\n`);
  }
  if (!json) {
    deps.stdout(
      `${done.rule} is now ${done.to === "removed" ? "removed" : `in ${done.to} mode`}, on a person's approval (idea ${done.idea}).\n`,
    );
  }
  return 0;
}

const activateHelp: CommandHelp = {
  purpose:
    "Changes a guardrail's mode, or removes it, only when a person has approved that change on the idea's issue. The approval is a comment from the owner login, made after the request, with the line approve <rule>:<from>><to>. The owner login is ownerLogin in .claude/harness.json, else the repository's owner. On approval it rewrites the rule in .claude/guardrails.yaml, regenerates the settings deny list for a deny rule, and records a guardrail.activated event. An approving comment that carries a sender line still approves, but the change warns on stderr and in the JSON warning field, and also records a guardrail.approval-warned event. " +
    MARKER_AUTHORS_HELP +
    " A local overlay that cannot be read, or a repo root that cannot be found, refuses with the flag on or off.",
  when: "After guardrail request has posted the request and the owner has commented the approval line on the idea's issue, to apply exactly that change.",
  whenNot:
    "Before the approval is on the issue: the command refuses and posts a refusal comment instead, and an agent-applied label never counts as approval. To ask for the change, run guardrail request first.",
  flags: {
    to: "The mode to move to: enforce, audit or removed; removed deletes the rule's line from the inventory. It must differ from the rule's current mode.",
    idea: "The number of the idea whose issue carries the request and the approval; the idea must have an issue.",
    ledger:
      "The ledger file the change is recorded in, relative to the working directory; by default the shared ledger of the main checkout.",
  },
  operand: "The guardrail rule to change, as named in .claude/guardrails.yaml.",
  examples: [
    {
      command:
        "harness guardrail activate flag-activation --to enforce --idea 1500",
      shows:
        "with the owner's approval on the issue, the rule is in enforce mode and the change is recorded; without it, the command refuses, leaves the mode unchanged and posts one refusal comment",
    },
    {
      command:
        "harness guardrail activate flag-activation --to enforce --idea 1500 --json",
      shows:
        "the result as one JSON object: rule, from, to, idea, issue, activated, reason, refusalPosted and commentUrl when refused, or warning when the approving comment carries a sender line",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the change is applied: the mode changed, or the rule was removed; stderr carries a warning when the approving comment carries a sender line",
    },
    {
      code: 1,
      meaning:
        "refused and the mode is unchanged: no request on record, no approval comment from the owner (a label does not count), an unknown --to, the rule already in that mode, or an idea with no issue; also a gh call that failed, or a ledger event rejected after the change, which stays in place and whose message names the command to record it. With marker-known-authors on, a missing ownerLogin refuses before the approval is read, and a comment whose author cannot be read refuses with that reason on stderr",
    },
    {
      code: 2,
      meaning:
        "the rule, --to or --idea is missing, or a flag the command does not declare",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "on approval, rewrites the rule's line in .claude/guardrails.yaml, regenerates .claude/settings.json for a deny rule, and appends a guardrail.activated event (guardrail.approval-warned as well when the approval carries a sender line); a refusal changes no mode and posts one refusal comment on the idea's issue",
  },
  seeAlso: ["guardrail request", "guardrail status", "guardrail deny"],
};

export const activate: Command = {
  help: activateHelp,
  summary:
    "change a guardrail's mode or remove it, only on the owner's approval of that change",
  operand: "rule",
  options: { to: "string", idea: "string", ledger: "string" },
  async run(context) {
    try {
      return await activateMode(context);
    } catch (error) {
      if (
        error instanceof GuardrailError ||
        error instanceof IdeaError ||
        error instanceof JudgeError
      ) {
        return fail(context, error.message, FAILED);
      }
      throw error;
    }
  },
};
