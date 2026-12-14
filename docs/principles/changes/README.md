# Changes principles

What a commit and a pull request carry before they land. Each line is the rule in short; its link holds the full rule.
Rules marked _Enforced_ or _Audited_ are checked by a hook; the rest are
guidance ([Enforcement](../README.md#enforcement)).

- **[Conventional Commits](conventional-commits.md),** lowercase imperative subjects. Enforced on commit.
- **[Commits carry the owner's identity](commits-carry-the-owners-identity.md).** Every commit's author is the owner's; never set a local `user.name` or `user.email`; name the role in a trailer.
- **[Typecheck, lint, format, and related unit tests pass before a commit or in CI `check`](checks-before-commit.md).** The commit hook typechecks, lints and formats; CI `check` runs related tests and type-aware lint; CI `full` must be green for the head before it lands. _Enforced: commit hooks, post-edit hook, stop hook, CI `check`, CI `full`, judge precheck._
- **[Refs until green](refs-until-green.md).** An issue whose outcome needs a live or nightly run gets `Refs`, never `Closes`, until a green run is recorded.
- **[Change evidence matches its head and profile](change-evidence.md).** A pull request's Evidence section names the checks run on its current head, with the parts its profile needs. _Audited: `judge-evidence`_.
- **[Scans pass before merge](scans-pass-before-merge.md):** `mise run scan`. Ignore narrowly, with a reason.
- **[Specs, plans and briefs are written in ASD-STE100](ste100-specs-plans-briefs.md).** Run `node skills/bin/harness.mjs ste check <file>` until it passes. _Audited: `decision post brief` runs the same check._
- **[Record significant decisions](record-significant-decisions.md)** as ADRs; when a step refines an earlier decision, record why.

Back to [`AGENTS.md`](../../../AGENTS.md).
