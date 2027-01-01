import {
  evidenceArguments,
  noTestLine,
  noTestsIn,
  writeEvidence,
  type EvidenceInput,
  type EvidenceResult,
} from "../evidence/index.js";
import { JudgeError } from "../judge/index.js";
import type {
  CliDeps,
  Command,
  CommandContext,
  CommandHelp,
} from "../runtime/index.js";
import { evidenceSigned, writerAuthorOf } from "./pr-author-marker.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";
import { evidenceNoTestFailsOn, onActionsWhenOn } from "./pr-evidence-route.js";
import { refusalsOf, testFileRefusalsOf } from "./pr-evidence-refusals.js";
import { liveProofReaders } from "./outcome-provenance.js";

export { refusalsOf };

const USAGE =
  "Run `harness pr evidence <pr> --run <command>... [--diagram <file>] [--test '<command>'...] [--json]`, once per command. A code profile needs --diagram and --test; a docs-only profile needs no --test and no local kb-check, as full.yml runs kb-check --strict, dispatched once per landing by harness queue merge.";

function diagramPort(
  deps: CliDeps,
  diagram: string | { text: string } | undefined,
): Pick<EvidenceInput, "diagram"> {
  if (diagram === undefined) {
    return {};
  }
  if (typeof diagram === "string") {
    return {
      diagram: { path: diagram, read: (path) => deps.fs.readFile(path) },
    };
  }
  return {
    diagram: {
      path: "the diagram argument",
      read: () => Promise.resolve(diagram.text),
    },
  };
}

export async function refuseBlocked(
  context: CommandContext,
  commands: readonly string[],
  tests: readonly string[],
): Promise<string> {
  const { deps } = context;
  if (commands.length === 0) {
    throw new JudgeError(`Missing --run. ${USAGE}`);
  }
  const root = await deps.root();
  const reasons = [
    ...(await refusalsOf(commands, "command", deps, root)),
    ...(await refusalsOf(tests, "test", deps, root)),
    ...(await testFileRefusalsOf(tests, deps.runner, root)),
  ];
  if (reasons.length > 0) {
    throw new JudgeError(
      `harness pr evidence refuses to run ${commands.length + tests.length} command(s) and test(s), so none ran: ${reasons.join("; ")}. Remove or change those, then rerun.`,
    );
  }
  return root;
}

export async function writeEvidenceFor(
  context: CommandContext,
  pr: number,
  commands: readonly string[],
  tests: readonly string[] = [],
  diagram?: string | { text: string },
): Promise<EvidenceResult> {
  const { deps } = context;
  const root = await refuseBlocked(context, commands, tests);
  const author = await writerAuthorOf(context);
  const noTestFails = await evidenceNoTestFailsOn(context);
  const result = await writeEvidence(deps.runner, {
    pr,
    repo: await repoOf(context),
    root,
    commands,
    tests,
    noTestFails,
    env: deps.env,
    ...liveProofReaders(deps.fs, deps.clock, root),
    ...diagramPort(deps, diagram),
    sign: (body) => evidenceSigned(deps.env, body, author),
  });
  return { ...result, noTestFails };
}

function evidenceInputs(context: CommandContext) {
  const flag = context.options["diagram"];
  const list = context.options["args-json"];
  if (typeof list !== "string") {
    return {
      commands: context.lists?.["run"] ?? [],
      tests: context.lists?.["test"] ?? [],
      diagram: typeof flag === "string" ? flag : undefined,
    };
  }
  const beside = [
    ...((context.lists?.["run"] ?? []).length > 0 ? ["--run"] : []),
    ...((context.lists?.["test"] ?? []).length > 0 ? ["--test"] : []),
    ...(typeof flag === "string" ? ["--diagram"] : []),
  ][0];
  if (beside !== undefined) {
    throw new JudgeError(
      `--args-json carries every argument in one list, so it cannot come with ${beside}. Put ${beside} in the list or drop --args-json, then rerun harness pr evidence.`,
    );
  }
  const { commands, tests, diagram } = evidenceArguments(list);
  return {
    commands,
    tests,
    diagram: diagram === undefined ? undefined : { text: diagram },
  };
}

export async function prEvidenceRun(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const pr = prNumber(context.operand, USAGE);
    const { commands, tests, diagram } = evidenceInputs(context);
    const routed =
      context.options["args-json"] === undefined
        ? await onActionsWhenOn(context, pr, { commands, tests, diagram }, () =>
            refuseBlocked(context, commands, tests),
          )
        : undefined;
    if (routed !== undefined) {
      return routed;
    }
    const result = await writeEvidenceFor(
      context,
      pr,
      commands,
      tests,
      diagram,
    );
    const failures = result.runs.filter((run) => run.code !== 0).length;
    const proven = result.proof?.runs ?? [];
    const { profile } = result;
    const empty = noTestsIn([...result.runs, ...proven]);
    for (const why of empty) {
      deps.stderr(`${noTestLine(why, result.noTestFails)}\n`);
    }
    deps.stdout(
      json
        ? `${JSON.stringify({
            pr,
            head: result.head,
            profile: { name: profile.name, from: profile.from },
            runs: result.runs.map((run) => ({
              command: run.command,
              exit: run.code,
            })),
            tests: proven.map((run) => ({
              command: run.command,
              exit: run.code,
              verdict: run.verdict,
            })),
            noTest: empty,
          })}\n`
        : `Evidence written to PR #${pr} for head ${result.head.slice(0, 12)}, profile ${profile.name} (from ${profile.from}): ${result.runs.length} run(s), ${failures} failed${result.proof ? `, ${proven.length} test(s) at the merge base` : ""}.\n`,
    );
    const failedOnNoTest = result.noTestFails === true && empty.length > 0;
    return failures === 0 && !failedOnNoTest ? 0 : 1;
  } catch (error) {
    return failed(context, error);
  }
}

const evidenceHelp: CommandHelp = {
  purpose:
    "Runs each named command in a clean checkout of a pull request's head commit, after installing from each lockfile the dependencies of tools/kore or tools/harness its change touches (npm ci, a failed install refuses the runs), then writes the Run part of the PR body's Evidence section: each command's exit code and its output, cut to its last 60 lines with the full output collapsed when it fits. A writer session, while light-path or loop-self-change is on, also adds its own author line to the body and keeps every author line already there, whether the run is on this host or starts the evidence workflow: with evidence-on-actions on, the host adds the line to the body before it starts the workflow, since the workflow gets no model. Each named test runs in a clean checkout of the merge base of the head and the PR's base, with only the test files the PR changes applied from the head, where tools/harness is installed and its harness bundle built only when the merge base has tools/harness/package-lock.json, before the --run commands run there once as setup (their output is not proof); the Proof part then shows each test's output, each line cut to a fixed width with a note of how many characters it cut, and what it proves: a test that fails at the merge base proves the change, one that passes does not, one that fails only on a missing import or module is not enough, and one that could not run there, exit 126 or 127 or a command not found, does not prove it and is stated as could not run at the merge base, naming the missing command. The evidence profile comes from the PR's one shape label, else its changed paths, when every one is Markdown outside the agent and skill prompts (a docs-only profile), else its safety pattern, and is printed: a code profile needs a Diagram part, a Mermaid file given with --diagram and included as written, and a Proof part, at least one --test; a contract profile (shape:contract) needs the same, and its Run part also renders each environment overlay its change touches at the merge base and at the head, with kore platform render --offline, and shows the diff, stated byte-identical when it is empty, and not met when the renders differ or cannot be compared. The two renders of one overlay comparison share one throwaway admin password when the built kore CLI takes --throwaway-admin-password-stdin: it goes on stdin, never on argv or disk, so the renders differ only by what the change does. When the CLI takes no such flag, the run says the renders were given no throwaway admin password, since the random admin password can make the renders differ. When the CLI cannot print its usage, the run stops with an error that names the rebuild, and nothing is posted; a docs-only profile needs a --run that names kb-check, and a Diagram part only when the change alters a plan's or ADR's structure or a flow; a decision needs its brief, a Refs line in the body; a part a profile does not need is a stated skip line. A part the profile needs but the writer did not supply refuses, before anything runs, with the flag that supplies it. Then it posts the kore/evidence commit status on the head commit, carrying a digest of the section, so a later edit or push is detectable: success when every command exits 0, failure otherwise. When the Actions run facts are in the environment, the status links to its run with target_url, and the Evidence section adds a line naming the run link, that it started from main and the head the run checks out. A --run command or named test ran no test when it names an integration or live spec to test-related, which runs only unit specs, or when its output shows that no test ran, or when it is a test-related command that exits 0 with no test counted. The section, stderr and the noTest list of the --json output then name the command and the command to use. While the evidence-no-test-fails flag is off in the local overlay, as by default, this is only reported, and neither the status nor the exit code changes. With the flag on, the status is failure and the run exits 1. With the evidence-on-actions flag on in the local overlay (off by default) the command starts the evidence workflow on main with the same arguments instead, after the same refusals, reads the --diagram file here and sends its text, adds a writer session's author line to the PR body here before it starts, waits for the run, prints its URL and conclusion, and exits 0 only when the run succeeded; the workflow then runs the commands and writes the section and the status.",
  when: "When a pull request's head is pushed and its change should show what it does and which tests prove it, before the judge reads it.",
  whenNot:
    "When the PR's checks are needed: use pr checks. A command or test that reaches a cluster, such as kubectl, helm or kore local, is refused, because evidence runs locally and never on a cluster.",
  flags: {
    run: "One command to run in the clean checkout of the head, as a shell line. Repeatable: the commands run in the order given. Required.",
    test: "One named test to run at the merge base with only the test files applied, as a shell line that runs it, never a bare path to a file without an execute bit, which is refused: give a command that runs the file: mise run test-related <path> for a unit spec (a *.spec.ts file under a package's src, and never a *.live.spec.ts file), npm --prefix <package> run test:integration -- <path inside the package> for an integration spec under integration/ in tools/harness or tools/kore. For any other file, including a *.live.spec.ts file, pass the command that runs the test, as a shell line. Repeatable, in the order given. Required for a code profile; for other profiles, without one the Proof part is a stated skip line. A test file that the pull request changes, applied at the merge base, is a *.spec or *.test file with a js, ts, jsx, tsx, mjs or cjs extension, a file named *Test.kt, *Tests.kt or *Spec.kt, or any file under a src/test/ directory.",
    diagram:
      "A file holding the change's Mermaid diagram, included in the Diagram part as it is written and never parsed. Required for a code profile; for other profiles, without one the Diagram part is a stated skip line.",
    "args-json":
      'For the evidence workflow: every argument as one JSON list of strings, such as ["--run","npm test"]. It accepts only --run, --test and --diagram, each followed by its value, and refuses all else; the value after --diagram is the Mermaid text itself, not a file. It cannot come with --run, --test or --diagram.',
  },
  operand: "The pull request number, such as 2192.",
  examples: [
    {
      command:
        "harness pr evidence 2192 --run 'npx vitest run src/evidence/cluster.spec.ts' --diagram .kore/diagram.mmd --test 'npx vitest run src/evidence/cluster.spec.ts -t refuses'",
      shows:
        "the PR body gains one Evidence section with the spec run's exit code and its output, the head commit it ran at, the Mermaid diagram as written, and the named test's verdict at the merge base; the printed profile is the one the PR's shape label or safety pattern gives",
    },
    {
      command:
        "harness pr evidence 2192 --run 'npm ci' --run 'npx vitest run src/evidence' --test 'npx vitest run src/evidence/cluster.spec.ts -t refuses'",
      shows:
        "two runs in order under one Evidence section, and the named test's output at the merge base with its verdict: whether it proves the change, passes, matches no test or could not run at the merge base so does not, or fails only on a missing import or module",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the section is posted, every --run command exited 0 and, with evidence-no-test-fails on, no --run command or named test ran no test. A named test's verdict does not change the exit code otherwise: it is in the section for the judge.",
    },
    {
      code: 1,
      meaning:
        "refused before anything ran: no --run, a command or test that reaches a cluster or that the guard would block, a test that is a file path without an execute bit, a PR that cannot be read or has no Safety pattern line, two shape labels, a part its profile requires that was not supplied (a --diagram or a --test), a --diagram file that cannot be read or is empty, a head that cannot be checked out, a merge base this checkout cannot name, or a contract whose kore CLI is not built. Refused before posting: a merge base whose tree git cannot read, which fails after the --run commands ran at the head and before pr evidence checks out the merge base for the named tests, a merge base whose harness bundle cannot build, which fails after the --run commands ran at the head and before any named test runs, a secret the scan finds, a scanner that cannot run, a body over GitHub's limit, a gh edit that fails, or a contract whose built kore CLI cannot print its usage, which stops with an error that names the rebuild, npm --prefix tools/kore run build. A status post that fails after the body is written exits 1 and names the rerun. A command that exited non-zero, or a contract whose renders differ or cannot be compared, is still posted, with a failure status, and the run exits 1. With evidence-no-test-fails on, a --run command or named test that ran no test is still posted, with a failure status, and the run exits 1. With evidence-on-actions on, a stop after the author line is written, a failed gh workflow run, a run that never appears or a run that does not finish, also exits 1, and that line stays in the body.",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "checks the PR's head out as a detached checkout under .kore/evidence, runs each command there, removes the checkout; for a contract, checks the merge base and the head out the same way, renders each touched environment overlay in each with the built kore CLI, offline, and removes both checkouts and its render output; for named tests, checks the merge base out the same way, applies the changed test files, installs tools/harness and builds its bundle there only when the merge base has tools/harness/package-lock.json, runs each test there, and removes it; replaces the body's Evidence section through gh, and posts the kore/evidence commit status on the head through gh api; with the evidence-on-actions flag on it instead, for a writer session with a model while light-path or loop-self-change is on, reads the PR body and writes it back through gh pr view and gh pr edit with the writer's author line added and every other line kept, then starts evidence.yml on main with gh workflow run, polls gh run list and gh run view until the run completes, and writes no Evidence section here; a refusal of the arguments or of the signer changes nothing, and a failed body read or write starts no workflow; a stop on this host after the author line is written, such as a failed gh workflow run, a run that never appears or a run that does not finish, keeps that line in the body, and so does a refusal the workflow makes",
  },
  seeAlso: ["pr open", "pr check", "pr checks"],
};

export const prEvidenceCommand: Command = {
  summary:
    "Runs named commands at a pull request's head, and named tests at its merge base, in clean checkouts, and writes their output into the PR's Evidence section.",
  operand: "pr",
  options: {
    run: "list",
    test: "list",
    diagram: "string",
    "args-json": "string",
  },
  help: evidenceHelp,
  run: prEvidenceRun,
};
