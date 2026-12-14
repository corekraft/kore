---
status: active
summary: Accepted 2026-12-01 from the owner's grilling. Code and config carry no comments; a pinned ast-grep check finds them, one mechanical strip removes the existing ones, and the check then enforces at edit, commit and CI.
last-verified: 2026-12-03
---

# No Code Comments Plan

## Purpose

Names, types and tests carry intent; domain docs and ADRs carry the why, in the
domain's own terms. This plan removes every comment from code and config and
keeps them out with a deterministic check.

On 2026-12-01 a prototype ast-grep rule set found 19,924 comment nodes in 3,417
files, in 1.3 s of wall time over the whole tree and 0.1 s for one file, so every
check in this plan runs locally.

[Comment](../../docs/domains/factory/GLOSSARY.md#code-text) and
[Directive](../../docs/domains/factory/GLOSSARY.md#code-text) are defined in the
factory glossary.

## Decisions

Recorded in [Code and config carry no comments](../../docs/decisions/0204-code-and-config-carry-no-comments.md).

The owner settled these in the grilling of 2026-12-01; an adversarial review the
same day added the scope table and decisions 9 and 10, which follow from them.

1. **Scope** is every tracked file in the table below. Markdown is out of scope,
   HTML comments and code fences included.

   | Files                                                                                                                      | Rule                                                      |
   | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
   | `*.ts`, `*.mts`, `*.cts`                                                                                                   | ast-grep TypeScript                                       |
   | `*.tsx`                                                                                                                    | ast-grep Tsx                                              |
   | `*.js`, `*.mjs`, `*.cjs`                                                                                                   | ast-grep JavaScript                                       |
   | `*.kt`, `*.kts`                                                                                                            | ast-grep Kotlin                                           |
   | `*.sh`, and extensionless scripts with a shell shebang (`tools/kore/.husky/*`, `infra/hosts/vps/**/files/*`)               | ast-grep Bash, through `languageGlobs`                    |
   | `*.tf`, `*.hcl`                                                                                                            | ast-grep Hcl                                              |
   | `*.yaml`, `*.yml` outside `**/templates/**`                                                                                | ast-grep Yaml                                             |
   | `*.json`, `.manifest` (OPA bundles)                                                                                        | ast-grep Json                                             |
   | Helm `**/templates/**`, `*.tpl`, `*.gotmpl`                                                                                | line-start: `#`, `{{/*`, `{{- /*`, outside a block scalar |
   | `Dockerfile*`, `*.rego`, `*.conf`, `.gitignore`, `.prettierignore`, `.dockerignore`, `.helmignore`, `.trufflehog-exclude*` | line-start: `#`                                           |
   | `*.j2`                                                                                                                     | line-start: `{#`                                          |
   | `*.toml`, `.gitattributes`                                                                                                 | line-start: `#`                                           |
   | `.npmrc`, `ansible.cfg`                                                                                                    | line-start: `#`, `;`                                      |
   | `20auto-upgrades` (apt conf)                                                                                               | line-start: `//`                                          |

2. **Doc comments are comments.** JSDoc goes with the rest.
3. **Suppressions are comments.** Each moves into its tool's config file or is
   fixed. A string a tool reads is data: a config `reason` field, a YAML block
   scalar's content, and a `.j2` line outside `{# #}`, which renders into the
   target file.
4. **Existing comments go in one strip.** Knowledge that lives only in a comment
   has not earned a place in domain docs. The strip diff holds only deletions
   and formatter output.
5. **Code links to nothing.** The `(ADR nnnn)` citations go; charters' `owns`
   globs map files to domains.
6. **The tool is ast-grep,** pinned in `.mise.toml`. A line-start rule gets a
   tokenizer only when the strip shows a trailing comment it misses.
7. **Exemptions are exact paths** for content Kore does not author: patches
   (`*.diff`) and vendored upstream files.
8. **It runs in three places:** the post-edit hook on the edited file, the commit
   hook on staged files, and CI `check` on the whole tree. CI is the gate a
   host's hooks path cannot switch off.
9. **Rules have tests,** kept beside the rules (`ast-grep test`), covering
   strings, template literals, heredocs, YAML block scalars and the shebang.
10. **Identical output is the proof.** A change whose parsed, rendered or
    compiled output is identical to its base needs no live run, and the judge
    accepts a green identity check in its place.
11. **The rule's text lives in `CONTRIBUTING.md`;** AGENTS.md carries one pointer
    line to it.
12. **[Integration specs may stub a domain's own cluster-facing modules](../../docs/decisions/0104-integration-specs-may-stub-a-domain-s-own-cluster-facing-modules.md)'s header-comment clause is dropped,** not moved: the `vi.mock`
    call already declares the stub.

## Steps

Each item is one pull request for one writer, and its Done line is the check.
The spec is #2947; each item names its ticket.

### Step 1: Decision

- [x] The ADR records decisions 1 to 12, supersedes [Integration specs may stub a domain's own cluster-facing modules](../../docs/decisions/0104-integration-specs-may-stub-a-domain-s-own-cluster-facing-modules.md)'s header-comment
      clause, and refines AGENTS.md's live-run rule by decision 10. Written by
      the owner's session. Done: the ADR is merged and both glossary terms link
      it. Merged in #2973 (2026-12-02).

### Step 2: Audit

- [x] #2948 **Pin.** ast-grep in `.mise.toml`, its mirror in
      `infra/catalog/versions.yaml` (`tool-pins.spec.ts`), CI `check`'s
      `install_args` and the strings `.claude/hooks/workflow.test.mjs` asserts;
      an empty `sgconfig.yml` with its rule directory, and an `owns` entry for
      both in the context map. Done: `tool-pins.spec.ts`, `workflow.test.mjs`
      and kb-check pass.
- [x] #2949 **TypeScript and JavaScript rules** for the table's TypeScript, Tsx and
      JavaScript rows. Done: `ast-grep test` passes, with a valid case for a
      comment-like string and a template literal.
- [x] #2950 **YAML and JSON rules,** the Yaml rule ignoring `**/templates/**`. Done:
      `ast-grep test` passes, with a valid case for `#` in a quoted string and
      in a block scalar.
- [x] #2951 **Kotlin, Bash and Hcl rules,** with `languageGlobs` for the
      extensionless scripts. Done: `ast-grep test` passes, with a valid case for
      a heredoc line and for the shebang.
- [x] #2952 **Line-start rules** for the table's line-start rows. Done: fixtures pass,
      including one built from
      `infra/charts/*/templates/organization-composition.yaml`, whose block
      scalar's `#` lines stay unmatched.
- [x] #2953 **Task.** `mise run lint:comments [files…]` runs every rule on the given
      files or the whole tree and prints JSON: matches per language and per
      file, and the tracked files no rule covers and no exemption names. It
      exits 0 in audit. Done: a spec asserts the JSON shape and the exit code,
      and the uncovered list is empty on main.
- [x] #2954 **CI audit.** CI `check` runs the task on the whole tree and prints its
      JSON without failing. Done: the check log's JSON equals a local run at the
      same SHA.
- [x] #2955 **Reference issue.** The audit JSON at main's head is posted to the
      reference issue. Done: the issue holds the JSON and its SHA.

### Step 3: Suppressions and comment-reading code

One pull request per item. Each leaves typecheck, lint, scans and the related
tests green.

- [x] #2956 oxlint: each `oxlint-disable*` moves into `.oxlintrc.json` or is fixed.
      Done: `git grep -E 'oxlint-disable'` prints nothing.
- [x] #2957 semgrep: each `nosemgrep` moves into the semgrep config or is fixed. Done:
      `git grep nosemgrep` prints nothing.
- [x] #2958 shellcheck and TypeScript: each `shellcheck disable` and `@ts-expect-error`
      is fixed. Done: `git grep -E 'shellcheck disable|@ts-expect-error'`
      prints nothing.
- [x] #2959 Action release tags: each workflow action's `# vX.Y.Z` moves into
      `infra/catalog/versions.yaml`, and `workflow.test.mjs` reads it there.
      Done: no workflow line carries `#`, and `workflow.test.mjs` and zizmor
      pass.
- [x] #2960 Tests that read comments: every spec and test that asserts comment text
      in a code or config file reads data instead. Done: `git grep` over specs
      and tests for comment assertions prints nothing.

### Step 4: Identity check

- [x] #2961 **Runner, YAML and JSON.** `mise run identity-check <base> <head>` checks
      every file changed between two commits; YAML and JSON must parse to equal
      values (`yq -o=json`). Done: specs show it passes on a comment-only change
      and fails on a one-character value change.
- [x] #2962 **TypeScript and JavaScript:** equal output from the pinned esbuild with
      comments dropped. Done: the same pair of specs for TS and JS.
- [x] #2963 **Helm:** each chart's `helm template` output parses to equal values. Done:
      the same pair of specs for a chart.
- [x] #2964 **Kotlin, shell, HCL and the line-start languages:** equal ast-grep syntax
      trees with comment nodes removed, or equal text with comment lines
      removed for line-start languages; Rego through `opa parse --format json`.
      Done: the same pair of specs for each.
- [x] #2965 **Judge.** The judge accepts a green identity check named in Evidence in
      place of the live run for a cluster-facing `no-behaviour-change`
      (`tools/harness/src/judge/verdict.ts`). Done: a spec shows the live run
      still required without it and lifted with it.

### Step 5: Strip and enforce

- [x] #2966 **Strip script.** A script runs `ast-grep scan --update-all` with an empty
      fix per rule and the line-start removals, drops the lines it empties, then
      runs `mise run format`. Done: specs on the rule fixtures show only
      comments removed.
- [x] #2967 **Strip.** One pull request at a fixed head runs the strip script and
      flips the task to exit non-zero on a match. Its Evidence shows: the audit
      JSON at its own base; the stripped file set equal to that JSON's;
      the identity check green between base and head; the task at zero matches;
      `mise run vps-lint` green. Done: merged, and the reference issue is
      closed with that comparison.
- [x] #2968 **Commit hook.** `tools/kore/.husky/pre-commit` runs the task on staged
      files through `pinned`. Done: `.claude/hooks/pre-commit.test.mjs` shows a
      staged comment refuses the commit.
- [x] #2969 **Post-edit hook.** `tools/harness/src/hook/feedback.ts` runs the task on
      every edited file, before its tracked-file gate. Done: a spec shows the
      report for a comment written in a YAML file.
- [x] #2970 **Rule text.** `CONTRIBUTING.md` states the rule; AGENTS.md's Code section
      has exactly one line linking it; the context map lists `CONTRIBUTING.md`
      among the platform owner's files. Done: kb-check passes and
      `grep -c CONTRIBUTING.md AGENTS.md` prints 1.

- [ ] #3076 **Live-run strip.** The strip kept the comments in the files
      whose removal changes rendered cluster output, exempted by exact path in
      `ast-grep/exemptions.json`: the OPA authorizer bundle's `.rego` files and
      their sources, the platform-dns corefile, the database-routes composition
      and the image-policy rego. Branch `plan20/3076` strips them and removes
      the exemptions; it merges after a recorded green live run with
      `platform-argocd-delivery` off in a throwaway overlay on a fresh local
      profile (the owner's option 1). Done: merged, no "kept until a live run"
      exemption left, and `mise run lint:comments` at zero matches.

## Next

[The comment strip that needs a live run](https://github.com/corekraft/kore/issues/3076)
waits. Its run needs a fresh `local` profile, no live run happens on
kore-agents, and no host for it is decided. Later steps: the owner confirms
option 1 on the issue, the run is done and its outcome recorded, then the pull
request merges. Then close spec #2947 and set this plan to done.
