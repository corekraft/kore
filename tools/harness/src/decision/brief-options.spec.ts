import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseBrief } from "./brief.js";
import { optionLetterOf } from "./option-name.js";

// parseBrief reads an option's letter through optionLetterOf, which its own spec tests; this spec gives it a
// stand-in that opens a line with "(x)" or "**(x)**" as its letter, so the selection of option lines is tested alone.
vi.mock("./option-name.js", () => ({ optionLetterOf: vi.fn() }));

// The Options sections of the three open decisions #2763, #2769 and #2770, as their briefs write them: paragraphs
// with bold labels, bullets with bold labels, and bullets followed by prose that is no option.
const OPTIONS_2763 = [
  "**(a) Nothing in the repository; rely on identities (ADR 0091).** Pane writes are bounded by GitHub App token scopes and rulesets. Downside: identities do not stop file writes from Bash.",
  "**(b) Role definition only.** Keep `tools: Read, Grep, Glob, Bash` in `.claude/agents/<role>.md`, and add explicit `disallowedTools` for Edit, Write and NotebookEdit. Two-way on its own: a git revert undoes it.",
  "**(c) Enforced read-only environment for read-only panes.** Run reader-type panes under an OS sandbox or as a separate OS user. The only option that stops Bash writes at the boundary.",
  "**(d) Terminal-level permissions in hc.** Not assessed: `hc --help` and `hc run --help` were refused by the read-only guard in this session.",
  "**(e) Narrow no-merge refusal for read-only roles that hold a PR-write token**, by extending `role-no-merge` to them. Downside: ADR 0091 freezes guard growth.",
];

// #2769's Options section as its brief writes it, bullets and the Rejected bullet included.
const SECTION_2769 = [
  "- **(a) The proposed shape, in four slices, with the amendments in the Recommendation.** `harness session prune` is read-only by default: it prints would-remove and kept-with-reason, and `--apply` removes. It touches only worktrees under the main root's `.claude/worktrees/`. `--apply` removes a worktree and force-deletes its local branch only when a merged PR has that branch at the worktree HEAD and the worktree is clean (the checks in `removeMergedWorktree`, `tools/harness/src/session/close-worktree.ts:111`, which `session close --remove-worktree` runs today, `close-hc-command.ts:22`). It keeps, each with a reason: dirty or unmerged worktrees, any whose hc terminal is live, the main checkout, detached worktrees, and any outside that folder. Slices: P1 extract the check, P2 parse `git worktree list --porcelain`, P3 dry-run classify, P4 the command with `--apply`. P1 to P3 are two-way doors and can start now. P4 (`--apply`) is a one-way door and waits for the owner. Main downside: `--apply` deletes local directories and branch refs by a rule, so its blind spots (ignored files, live terminals) must be closed before the owner approves it.",
  "- **(b) Prune only a named worktree: `harness session prune <name> [--apply]`.** Same checks, same one-way door at `--apply`, but each removal names one worktree, so a wrong rule removes at most that one. Main downside: the 77 worktrees in `.claude/worktrees/` stay until someone names each one, which is the pile-up #2676 section 11 says must not happen.",
  "- **(c) Dry run only; a person removes by hand.** P1 to P3 are two-way and the harness destroys nothing. Main downside: removal becomes manual `git worktree remove` and `git branch -D` for every merged worktree, which is the friction #2676 section 11 is meant to remove, and it is error-prone.",
  "- **(d) Keep `session close --remove-worktree` as it is and do not delete that flag.** Main downside: it keeps the command that failed 467 of 1,166 times (40%) alive, and it contradicts #2676 section 11, which deletes `session close`.",
  "- Rejected: a sweep on merge (a hook removes worktrees with no person running anything). It is destruction on a trigger and is harder to stop than (a).",
];

/** The four lettered options of #2769, without their bullets: the Rejected bullet is no option. */
const OPTIONS_2769 = SECTION_2769.slice(0, 4).map((line) => line.slice(2));

const OPTIONS_2770 = [
  "(e) Accept section 10 as written. The refusal stops and no rule id replaces it, so writers may edit `skills/bin`, `.claude/hooks`, the settings and `.claude`.",
  "(a) A new rule id, for example `role-guard-file`, with its own row. Main downside: ADR 0091 freezes guard growth.",
  "(b) A new id in audit, then requested, approved and activated. This is the ADR 0080 path with no exception.",
  "(c) Keep the id `role-read-only` for the guard-file refusal only. No new id, no mode change, no deny rule.",
  "(d) A deny rule in `.claude/settings.json`. It covers the file tools only, and it is not enforced at every step.",
];

const PROSE_2770 = [
  "Which options keep the protection enforced at every step: (c) does, with no new id, no audit window and no deny rule.",
  "Note on section 10 as written: removing the row alone does not stop enforcement. An unlisted id still blocks.",
];

/** A complete brief body whose Options section is the given text; every other section is valid. */
function bodyWith(options: string): string {
  const sections: readonly (readonly [string, string])[] = [
    ["Question", "Which store holds the backups?"],
    [
      "Declared category",
      "Architecture (a new dependency or external service)",
    ],
    ["Options", options],
    ["Evidence links", "- #2246"],
    ["Recommendation", "Option A, because the restore drill needs it."],
    [
      "Two-way-door tests",
      "- [x] Behind an off flag\n- [ ] git revert undoes it completely\n- [x] No external effect\n- [ ] Destroys nothing",
    ],
    [
      "What was tried to make it reversible",
      "A flag, behind which the store is read but not written.",
    ],
    ["Unblocks", "#101 and #102"],
    ["Recommended default and its date, or none", "none"],
  ];
  return sections
    .map(([heading, text]) => `### ${heading}\n\n${text}\n`)
    .join("\n");
}

/** The options parseBrief reads from a body whose Options section is the given text. */
function optionsOf(options: string): readonly string[] | undefined {
  const result = parseBrief(bodyWith(options));
  return "brief" in result ? result.brief.options : undefined;
}

beforeEach(() => {
  vi.mocked(optionLetterOf).mockImplementation(
    (line) => /^\*{0,2}\(([a-e])\)/.exec(line)?.[1],
  );
});

describe("parseBrief reads only the lettered option lines of the open decisions (#2846)", () => {
  it("reads each paragraph option of #2763 as its own line, with its bold label and letter", () => {
    expect(optionsOf(OPTIONS_2763.join("\n\n"))).toEqual(OPTIONS_2763);
  });

  it("reads each bulleted option of #2769 without its bullet, and drops the Rejected bullet, which opens no letter", () => {
    expect(optionsOf(SECTION_2769.join("\n"))).toEqual(OPTIONS_2769);
  });

  it("drops the prose after the bulleted options of #2770, which opens no letter, and keeps the lettered options in their order", () => {
    const body = [
      ...OPTIONS_2770.map((line) => `- ${line}`),
      "",
      ...PROSE_2770,
    ].join("\n");

    expect(optionsOf(body)).toEqual(OPTIONS_2770);
  });

  it("reads every line as an option when no line opens with a letter, so an unlettered list reads as before", () => {
    expect(optionsOf("Ship it now\n\nHold it for a week")).toEqual([
      "Ship it now",
      "Hold it for a week",
    ]);
  });
});
