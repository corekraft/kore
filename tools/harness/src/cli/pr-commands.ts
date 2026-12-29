import { JudgeError } from "../judge/index.js";
import {
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import { failed } from "./judge-shared.js";
import { prCheckCommand } from "./pr-check-command.js";
import { prChecksRun } from "./pr-checks-command.js";
import { renderedDeclaration } from "./pr-open-declaration.js";
import { gatedBody } from "./pr-open-prepare.js";
import { reportOpened } from "./pr-open-report.js";

const USAGE =
  "Run `harness pr open --title <title> --pattern <pattern> [--body <summary> | --body-file <path>] [--issue <n>] [--closes] [--idea <number or slug, or none>] [--expand-step <pr or none>] [--reason <sentence>] [--pattern-override <reason>] [--run <command>...] [--base <branch>] [--head <branch>] [--dry-run] [--json]`.";

const NONE = "none";

function text(context: CommandContext, name: string): string | undefined {
  const value = context.options[name];
  return typeof value === "string" && value !== "" ? value : undefined;
}

function overrideOf(context: CommandContext): string | undefined {
  const value = context.options["pattern-override"];
  if (value === undefined) {
    return undefined;
  }
  return typeof value === "string" ? value : "";
}

function expandStepOf(
  context: CommandContext,
): number | typeof NONE | undefined {
  return text(context, "expand-step") === NONE
    ? NONE
    : number(context, "expand-step");
}

function required(context: CommandContext, name: string): string {
  const value = text(context, name);
  if (value === undefined) {
    throw new JudgeError(`Missing --${name}. ${USAGE}`);
  }
  return value;
}

function number(context: CommandContext, name: string): number | undefined {
  const value = text(context, name);
  if (value === undefined) {
    return undefined;
  }
  if (!/^\d+$/.test(value) || Number(value) < 1) {
    throw new JudgeError(
      `--${name} must be a number such as 746, not "${value}". ${USAGE}`,
    );
  }
  return Number(value);
}

export async function prOpenRun(context: CommandContext): Promise<number> {
  const { deps } = context;
  try {
    const title = required(context, "title");
    const pattern = required(context, "pattern");
    const issue = number(context, "issue");
    const expandStep = expandStepOf(context);
    const idea = text(context, "idea") ?? NONE;
    const reason = text(context, "reason");
    const patternOverride = overrideOf(context);
    const rendered = await renderedDeclaration(context, {
      pattern,
      issue,
      idea,
      expandStep,
      reason,
      patternOverride,
    });
    const { body, repo } = await gatedBody(context, {
      pattern,
      idea,
      body: rendered.body,
      ...(issue === undefined ? {} : { issue }),
      ...(patternOverride === undefined ? {} : { patternOverride }),
    });
    for (const warning of rendered.warnings) {
      deps.stderr(`warning: ${warning}\n`);
    }
    if (context.options["dry-run"] === true) {
      deps.stdout(body);
      return 0;
    }
    const base = text(context, "base");
    const head = text(context, "head");
    const done = await deps.runner.run(
      "gh",
      [
        "pr",
        "create",
        "--repo",
        repo,
        "--title",
        title,
        "--body",
        body,
        ...(base === undefined ? [] : ["--base", base]),
        ...(head === undefined ? [] : ["--head", head]),
      ],
      { cwd: await deps.root() },
    );
    if (done.code !== 0) {
      throw new JudgeError(
        `gh pr create failed: ${done.stderr.trim()}. Check \`gh auth status\`, that the branch is pushed, and that no PR is open for it, then rerun \`harness pr open\`.`,
      );
    }
    await reportOpened(
      context,
      done.stdout.trim(),
      rendered.warnings,
      idea,
      context.lists?.["run"] ?? [],
    );
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

const checksHelp: CommandHelp = {
  purpose:
    "Reads the check runs on a pull request through gh and says whether they are green, red or pending. With --wait it polls on a clock until the checks settle or about nine minutes pass.",
  when: "When you need a PR's CI state now, or need to wait for it before the next step.",
  whenNot:
    "When you need the writer's view of what to fix, with the judge's precheck applied: use pr check. To wait on several things at once, use harness wait.",
  flags: {
    wait: "Polls the checks every 15 seconds until they settle or about nine minutes pass; without it, reads them once.",
    head: "The commit the checks must be on, as a full or short SHA. A cached result for another head is not served, and a direct read runs with a warning. Without it, no head comparison runs.",
  },
  operand: "The pull request number, such as 746.",
  examples: [
    {
      command: "harness pr checks 746",
      shows:
        "PR 746's checks read once: green when all pass, red naming the failed checks, pending while they run",
    },
    {
      command: "harness pr checks 746 --wait",
      shows: "the same, polled until the checks settle or the bound passes",
    },
    {
      command: "harness pr checks 746 --json",
      shows:
        "the state, the failed and pending check names and each check, as one object",
    },
  ],
  exits: [
    { code: 0, meaning: "every check passed" },
    {
      code: 1,
      meaning:
        "a check failed, or the PR could not be read: no PR number, or gh failed or returned unreadable output",
    },
    {
      code: 2,
      meaning:
        "checks are still pending: after one read, or at the bound with --wait; poll again with ledger poll-github",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the PR's check runs through gh and writes nothing; --wait only sleeps between reads",
  },
  seeAlso: ["pr check", "harness wait", "ledger poll-github"],
};

const openHelp: CommandHelp = {
  purpose:
    "Opens a pull request whose body ends with the declaration the judge's precheck reads, rendered from the same module that parses it, and refuses before gh is reached any title, pattern or body it cannot use, and any body that names a repository link to a file HEAD does not have. A backticked flag-shaped name that no environment overlay at HEAD declares and the diff does not add only warns on stderr while the pr-open-flag-names row is audit; in enforce it refuses. For a feature-flagged, dark-launched or branch-by-abstraction declaration it also runs the judge's pattern-match check on the diff from origin/main to HEAD, and refuses a mismatch before gh pr create while the judge-pattern-match row is enforce; in audit it warns on stderr instead. A --base or --head skips that diff check, which the judge then decides. With --issue it also reads the ticket's Safety pattern line through gh, and refuses a --pattern that differs from it, unless --pattern-override gives the reason, a ticket line that names no safety pattern, and a ticket gh cannot read, while the judge-pattern-match row is enforce; in audit each of those warns on stderr instead. With the review-at-open flag on, it also starts the principles review in the background once the PR exists, so the review runs beside CI. With the pr-open-quick-checks flag on, it first runs the quick checks of the body and the change, and a failed check refuses with its repair before anything opens.",
  when: "When a writer's branch is pushed and its change is ready for the judge.",
  whenNot:
    "When a PR for the branch is already open: gh refuses a second one, so check the open PR with pr check. To see the body without opening anything, add --dry-run.",
  flags: {
    title: "The pull request title, passed to gh. Required.",
    pattern:
      "The safety pattern the change declares: no-behaviour-change, feature-flagged, dark-launched, branch-by-abstraction or expand-contract, or none, which needs --reason and is refused while the judge-pattern-none flag is off in the local overlay, or activation, which is refused while the judge-activation flag is off in the local overlay. With --issue, a pattern that differs from the ticket's Safety pattern line is refused, while the judge-pattern-match row is enforce, unless --pattern-override is given. Required.",
    reason:
      "One sentence saying why no safety pattern fits, written as a Reason: line above the Safety pattern line. Required with --pattern none, and refused for any other pattern.",
    "pattern-override":
      "The reason written as a Pattern override: line above the Safety pattern line. One sentence, on one line. Without it, a mismatch with the ticket's Safety pattern line is refused, while the judge-pattern-match row is enforce. It does not bypass a ticket line that names no safety pattern, or a ticket gh cannot read; those follow the same row.",
    body: "The body summary, given inline. Cannot be given with --body-file.",
    "body-file":
      "A path, relative to the working directory, to read the body from exactly as the file holds it. Cannot be given with --body.",
    issue:
      "The issue number the PR refs, written as Refs #n, or as Closes with --closes. Its body's Safety pattern line, read through gh, is checked against --pattern; a mismatch is refused while the judge-pattern-match row is enforce, and warned on stderr in audit.",
    closes:
      "Writes Closes instead of Refs. Beside --idea it warns, citing ADR 0079; it is never refused.",
    idea: "The idea the PR serves, by number or slug, written as an Idea: line. none, the default, writes no Idea line and records none on the link.",
    "expand-step":
      "The merged expand PR's number, written as an Expand step: line. Required for expand-contract, and refused for any other pattern. none, for a contract that is itself the expand step, writes no Expand step line.",
    run: "One command to run at the new PR's head in a clean checkout, through pr evidence, to write its Evidence section and kore/evidence status. Repeatable: the commands run in the order given. Without it, pr open warns that no Evidence section was written.",
    base: "The base branch, passed to gh pr create.",
    head: "The head branch, passed to gh pr create. With --head, the reference check (links and flag names at HEAD) is skipped, because HEAD is not the head named. With the pr-open-quick-checks flag on, the quick checks run in the checkout that holds the named branch, and a branch that no checkout holds is refused with the git worktree add command that checks it out, and a branch that only a prunable worktree lists is refused with git worktree remove of that one stale entry (its listed directory), then git worktree add.",
    "dry-run":
      "Prints the body that would be posted, and the pattern check's result on stderr, and creates nothing. A refusal still refuses under --dry-run while the judge-pattern-match row is enforce: a ticket pattern mismatch, a ticket line that names no safety pattern, a ticket gh cannot read, and a diff pattern mismatch. A body that names a link to a file HEAD does not have refuses under --dry-run too. An undeclared flag-shaped name warns on stderr under --dry-run too, while its row is audit. With the pr-open-quick-checks flag on, --dry-run also runs the quick checks: it fetches origin/<base> alone, which updates its remote-tracking ref, and runs the tests of the changed unit specs; it still opens nothing.",
  },
  examples: [
    {
      command:
        "harness pr open --title 'Document the pr domain' --pattern no-behaviour-change --issue 1797 --body 'Help records for the pr commands.'",
      shows:
        "the PR URL printed once gh has opened it, with the body's Refs line and sender line",
    },
    {
      command:
        "harness pr open --title 'Split the flag work' --pattern expand-contract --expand-step 812 --body-file summary.md --dry-run",
      shows:
        "the body that would be posted, ending with its Safety pattern line, and nothing opened",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the PR is open and its URL printed; with --dry-run, the body printed and nothing created. A failed ledger link, an evidence refusal, a failing --run command or a --run command that ran no test is a warning on stderr and never changes this code",
    },
    {
      code: 1,
      meaning:
        "refused before gh was reached, or gh failed: a missing --title or --pattern, a number that is not a whole number of at least one, an expand-contract PR without --expand-step (or --expand-step on another pattern), both body flags, a body file that cannot be read, a body with approval syntax, or no sender the environment can name, a --pattern-override that is blank, spans two lines or has more than one sentence, or, while the judge-pattern-match row is enforce, a --pattern that differs from the --issue ticket's Safety pattern line without --pattern-override, a ticket that gh cannot read, a ticket line that names no safety pattern (--pattern-override does not bypass it), a diff that fails the pattern-match check, or a body that names a link to a file HEAD does not have (a flag no overlay declares refuses only in enforce, and warns on stderr in audit); or gh pr create failed",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads the files and overlays at HEAD and the diff from origin/main to HEAD through git (git cat-file, ls-tree, show and diff, only for a body that names a link or a flag-shaped name), refuses a body that names a missing link before gh pr create, warns on stderr for an undeclared flag while the pr-open-flag-names row is audit (it refuses in enforce), reads the diff from origin/main to HEAD through git and refuses a pattern mismatch before gh pr create while the judge-pattern-match row is enforce, and warns on stderr in audit; a --base or --head skips the pattern check, and a --head also skips the reference check (for a feature-flagged declaration it also lists the overlays through a read-only gh api call); with --issue, reads the ticket's body through a read-only gh issue view call and, while the judge-pattern-match row is enforce, refuses before gh pr create a --pattern that differs from its Safety pattern line unless --pattern-override is given, a ticket line that names no safety pattern, and a ticket it cannot read (in audit each is a warning on stderr); otherwise opens a PR through gh in the repository, its body led by the sender line; with the light-path flag on in the main checkout, a spawned session with a model, or with the loop-self-change flag on there and an idea named, the body also carries a loop-change-author marker naming that session and model; when this pane is a writer, appends one pr.linked ledger event (PR number, session, idea), and a failed link is only a warning on stderr; with the review-at-open flag on in the local overlay, starts `harness review run <pr>` in the background for the new PR (the principles-review pane, not waited for), its output appended to .kore/state/review-at-open-<pr>.log; a missing harness bundle or malformed overlay is a warning on stderr naming `harness review run <pr>` as the fix, but a review that dies after launch is not reported to pr open, so read that log; then runs pr evidence for the PR with its --run commands, writing the Evidence section and the kore/evidence status, where a refusal, a failing command or a --run command that ran no test is only a warning on stderr (the evidence-no-test-fails flag decides whether the status is then failure); with the evidence-in-ci flag off in the local overlay, the checks run on this host as before; with evidence-in-ci and evidence-on-actions both on in the local overlay, the same --run refusal runs first, then a writer session's author line is written to the body (as pr evidence does), then the evidence workflow starts on main with those commands instead, its run line goes to stderr so stdout keeps the URL alone, and a run that does not succeed is a warning on stderr; then reads the new PR's labels, body and changed files through a read-only gh pr view call, and, when every changed path is a doc path, its diff through a read-only gh pr diff call, and prints on stderr one `Next:` line with the full pr evidence command its profile needs, --run commands included, with the --diagram and --test placeholders the profile needs (no --test for a docs-only profile, and --diagram only when a docs-only change alters a structure or flow), or, with --json, as its next field; a read that fails is a warning on stderr; to decide whether the change is a loop change (a change under tools/harness/src/judge/, the activation pattern, or a harness idea that the judge counts), it reads the changed files through gh api, including each renamed file's old path, and, for a harness idea, the idea record on main; for a loop change it reads the commits through gh api and warns on stderr for a commit with no Co-Authored-By trailer that names its model, and refuses nothing for it. With the pr-open-quick-checks flag on, it also checks, before the tests, whether the branch conflicts with origin/<base> (git merge-tree, which refuses only a real conflict). It also runs, before it opens anything, the body's declaration check, a format check on each changed TypeScript and config file the hook formats (prettier, from tools/kore), and the README Commands check (mise run test-related on its spec) when tools/kore/src/cli/commands.ts changes, the related unit tests of each changed unit spec file, through mise run test-related: the specs under tools/harness/src and tools/harness/tests, and under tools/kore/src; integration specs and live specs are not run here; the quick checks first fetch origin/<base> alone, and a failed fetch is a warning on stderr that the local copy replaces; a refusal there names the repair, and the quick checks of a named --head read the checkout that holds that branch. With the pr-open-quick-checks flag on, --dry-run also runs these quick checks, so it fetches origin/<base> (which updates its remote-tracking ref) and runs the tests of the changed unit specs. Apart from that fetch, --dry-run and every refusal create nothing",
  },
  seeAlso: ["pr check", "pr checks", "session spawn"],
};

export const prCommands: Record<string, Command> = {
  checks: {
    summary:
      "Reads a pull request's check runs and says whether they are green, red or pending.",
    operand: "pr",
    options: { wait: "boolean", head: "string" },
    help: checksHelp,
    run: prChecksRun,
  },
  check: prCheckCommand,
  open: {
    summary:
      "Opens a pull request with its declared safety pattern and the body the judge's precheck reads, and, with review-at-open on, starts its principles review.",
    options: {
      title: "string",
      pattern: "string",
      body: "string",
      "body-file": "string",
      issue: "string",
      closes: "boolean",
      idea: "string",
      "expand-step": "string",
      reason: "string",
      "pattern-override": "string",
      run: "list",
      base: "string",
      head: "string",
      "dry-run": "boolean",
    },
    help: openHelp,
    run: prOpenRun,
  },
};
