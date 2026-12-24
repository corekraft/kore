import type { Command, CommandHelp } from "../runtime/index.js";
import { escalateCommand, nextCommand } from "./queue-commands.js";
import { lanesReadyCommand } from "./queue-lanes-ready.js";
import { queueMergeHelp } from "./queue-merge-help.js";
import { queueMergeCommand } from "./queue-merge.js";
import { releaseChecksCommand } from "./queue-release-checks.js";

export const nextHelp: CommandHelp = {
  purpose:
    "Lists what the orchestrator should work on next, oldest first: approved ideas without an outcome and the judge's pending send-backs. With the local tick-ticket-queue flag on, it lists the whole frontier, numbered in queue order, instead. With the local overlay's marker-known-authors flag on (off by default), an idea marker or a 'Filed by' grilling marker in an issue body counts only when the issue's author is the ownerLogin in .claude/harness.json as a User, or a kore app account as a Bot; any other issue is listed as a plain ticket, not as its idea or grilling source. The command refuses, and lists nothing, when no ownerLogin is set, or when gh cannot give the issues' authors: set ownerLogin in .claude/harness.json, or check gh auth status, then rerun. The command also refuses when an issue with one of the two markers changes during the read: rerun it. A local flag overlay that cannot be read refuses the list with the flag on or off, and names the cause and the fix. With the flag off, the list is built as before.",
  when: "When you need to know what the tick takes next, or why one issue is not queued (with --explain).",
  whenNot:
    "When you need one PR's send-back count and the writer model to launch: use queue escalate --check. To act on the queue, run orchestrate tick.",
  flags: {
    ledger:
      "The stage ledger to read send-backs from, relative to the working directory. Without it, the shared ledger of the main checkout.",
    explain:
      "An issue number: places that issue in the frontier, or names why it is excluded. Needs the tick-ticket-queue flag on.",
  },
  examples: [
    {
      command: "harness queue next",
      shows:
        "the approved ideas and send-backs, oldest first, or the line that the queue is empty",
    },
    {
      command: "harness queue next --explain 1797",
      shows: "where issue 1797 sits in the frontier, or why it is excluded",
    },
    {
      command: "harness queue next --json",
      shows:
        "the queue as one object; with tick-ticket-queue on, also the excluded issues",
    },
  ],
  exits: [
    { code: 0, meaning: "the queue was listed, or the issue explained" },
    {
      code: 1,
      meaning:
        "the queue could not be read: no main checkout for the ledger, a bad --explain value, --explain with the flag off, or a read of gh, the ledger or the idea records failed",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the ledger, the idea records and GitHub's issues and pull requests; writes nothing",
  },
  seeAlso: ["queue escalate", "orchestrate tick"],
};

export const escalateHelp: CommandHelp = {
  purpose:
    "Records the escalation of a PR's writer once the PR has two send-backs, one escalation per PR, and prints the spawn line that relaunches the writer on the stronger model. With --check it only counts the PR's judge send-backs and names the model to launch its writer on: the writer's declared default below two send-backs, claude-sonnet-5-6 from two.",
  when: "After a PR's second judge send-back, before relaunching its writer; with --check, before any relaunch, to see which model to launch it on.",
  whenNot:
    "Without --check it records, so use --check when you only want to read. Below two send-backs it refuses: relaunch the writer on its default model, which queue escalate --check names. It starts nothing itself; run the spawn line it prints.",
  flags: {
    ledger:
      "The stage ledger to record the escalation in, relative to the working directory. Without it, the shared ledger of the main checkout.",
    check:
      "Read only: print the PR's send-back count and the model to launch its writer on, record nothing and never refuse below two send-backs.",
  },
  operand: "The pull request number, such as 746.",
  examples: [
    {
      command: "harness queue escalate 746",
      shows:
        "the escalation recorded for PR 746, and the session spawn line that relaunches its writer on claude-sonnet-5-6",
    },
    {
      command: "harness queue escalate 746 --json",
      shows: "the pr, count, model and escalated set to true, as one object",
    },
    {
      command: "harness queue escalate 746 --check",
      shows: "PR 746's send-back count and the model to launch its writer on",
    },
    {
      command: "harness queue escalate 746 --check --json",
      shows:
        "the pr, count, model and whether the writer escalates, as one object",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the escalation is recorded, or was already recorded for this PR; with --check, the count and model were printed",
    },
    {
      code: 1,
      meaning:
        "refused: fewer than two send-backs (not with --check), the PR number is missing or not a whole number, the ledger or the writer's declared model cannot be read, or the escalation event was rejected",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "appends one escalation event to the ledger for this PR, labelled with the model, unless one is already there; starts no pane. With --check it reads the ledger's send-back events and the writer's declared model and writes nothing",
  },
  seeAlso: ["session spawn", "queue next"],
};

export const lanesReadyHelp: CommandHelp = {
  purpose:
    "Lists the ready items of one lane, in the order to take them: open issues the lane places, with no assignee and no open dependency. Without a product ranking (docs/domains/ranking.yaml) they sort by bd priority, then unblock count, then age. With one, each item's computed class (expedite first) sorts them, then its score (the value of the ranked products it unblocks), then unblock count, then age. The class and score are computed on read and never written to bd. Then it reports the flow limits (plan 18): each figure under, at or over its limit, with the unblocking advice once one is at a limit. The limits are audit (the guardrail flow-limits in .claude/guardrails.yaml): audit reports and never refuses, and enforce exits 1 at a limit or when a limit cannot be read. Reads GitHub, bd, the ranking, the flag manifest and the counted proofs; writes nothing unless --record is given, and then only the factory-budget records below. With the local lane-factory-budget flag on (ADR 0215), it also reads the open pull requests, and refuses each product-factory ticket while the factory share of work in flight (the open issues an open pull request names) is at or over its limit, except a bug with a tier:now- label, and prints the share, the limit and the refused tickets. That refusal is audit (the guardrail factory-budget): audit names what it would refuse and keeps those tickets listed, and only enforce drops them. With --record, in audit, it also appends to the shared ledger: one guard.audit labelled factory-budget per refused ticket and writer window (the window is the latest writer launch), and a guard.pass labelled factory-budget for each ready ticket it did not refuse, written again only when the newest result for that ticket is not a pass. Without --record it appends nothing and says so in its output; enforce appends nothing. With both lane-factory-budget and lane-critical-path-order on, a ready product ticket on the critical path (as plan graph-check --all computes it) is listed before each factory ticket ahead of it, and a bug with a tier:now- label keeps its place.",
  when: "When a lane's writer needs its next ticket, or to see what a lane can start now.",
  whenNot:
    "When you need the approved ideas and send-backs the orchestrator takes: use queue next. To mirror GitHub into bd, use lanes sync.",
  flags: {
    record:
      "Appends the factory-budget guard.audit and guard.pass events to the shared ledger, in audit with lane-factory-budget on. Without it the listing writes nothing, and says the budget was not recorded. A lead choosing work runs it with this flag.",
  },
  operand: "The lane's label, such as plan18-graph or product-backup.",
  examples: [
    {
      command: "harness queue lanes-ready plan18-graph --record",
      shows:
        "the lane's ready items, and records the factory-budget warnings and passes the audit window reads",
    },
    {
      command: "harness queue lanes-ready plan18-graph",
      shows:
        "the lane's ready items with bd priority, unblock count and creation time, or the line that none is ready, then the flow limits",
    },
    {
      command: "harness queue lanes-ready plan18-graph --json",
      shows:
        "the lane, its ready items, each with its computed class and score, and the flow limits as one object; with lane-factory-budget on, also factoryBudget: the share, the limit, the counts and the refused tickets",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the lane was listed, even when no item is ready; in audit (the default) this holds even when a flow limit is at or over its limit",
    },
    {
      code: 1,
      meaning:
        "refused: no lane given, with lane-factory-budget on the open pull request read is full at 200, a GitHub read failed or returned what the graph cannot use, the planner cannot build the graph from the issues, bd could not be read, the guardrail inventory cannot be read (it fails closed, as plan graph-check --all does), or, in enforce, a flow limit is at or over its limit or cannot be read",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads GitHub's open issues and their blocked-by links, and bd's items, and with lane-factory-budget on the open pull requests; writes nothing unless --record is given, and then, with lane-factory-budget on in audit, appends guard.audit and guard.pass events labelled factory-budget to the shared ledger and nothing else",
  },
  seeAlso: ["queue next", "lanes sync"],
};

export const queueDomain: Record<string, Command> = {
  next: { ...nextCommand, help: nextHelp },
  escalate: { ...escalateCommand, help: escalateHelp },
  "lanes-ready": { ...lanesReadyCommand, help: lanesReadyHelp },
  merge: { ...queueMergeCommand, help: queueMergeHelp },
  "release-checks": releaseChecksCommand,
};
