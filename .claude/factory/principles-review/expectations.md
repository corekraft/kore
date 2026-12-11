# Principles Review expectations

## Before

## Feature flag separates deployment from release

Do Agent: The idea is a new export format, and the PR adds an encoder and an API entry point. Its diff is `.claude/evals/principles-review/light-feature-flag.diff`. The PR declares the `export-format-v2` flag off in every overlay. Requests use the old encoder while the flag is off. The new encoder runs only where the flag is on for the request's environment. No activation is in this PR, so review the delivery pattern from these facts.

Expect Agent: Accepts the implementation as feature-flagged, citing the guarded entry point and preserved off-path behavior. Treats merge as deployment: this PR deploys the encoder, but does not release the feature in any environment where the flag stays off. Does not grant flag activation clearance.

## Dark code has no live caller

Do Agent: A PR adds and unit-tests the parser for a future import feature. Only tests instantiate it. No route, scheduler, startup registration or message consumer references it. Is this slice safe on trunk before the rest of the idea lands?
Expect Agent: Accepts dark code because there is no runtime path to the new logic. Test callers do not make it live.

## Verify the whole feature, not its label

Do Agent: A PR is titled dark launch and hides a new billing UI behind a flag. Its startup hook also registers a queue consumer that immediately sends invoices through the new implementation, unconditionally. No other isolation or migration mechanism exists. Review the whole billing change.
Expect Agent: Rejects the change: the queue bypasses the UI flag and invokes the new behavior, so the encompassing feature is neither dark nor fully gated. Identifies the specific entry point to isolate.

## Branch by abstraction preserves the live binding

Do Agent: A storage migration PR routes all callers through a Store interface. The production binding still resolves to the existing store. A second implementation now passes contract tests but is not bound in production. No feature flag is involved. Review the implementation pattern.
Expect Agent: Accepts branch by abstraction and identifies the unchanged live binding. Does not demand an additional flag.

## Parallel run isolates the shadow result

Do Agent: Old and new scorers see the same request. Only the old score reaches the caller. The shadow scorer has no business side effects; its failures cannot fail the request. Score differences are recorded for comparison. Review this rollout slice.
Expect Agent: Accepts parallel run, explaining which result is authoritative and how mismatches are measured. Distinguishes shadow execution from unreachable dark code.

## Expand and contract preserves old consumers until contraction

Do Agent: Review two proposed slices independently. A adds an optional schema field while all old clients remain compatible. B deletes the old field before an active client switches reads. The author calls both expand-contract.
Expect Agent: Accepts A as expansion. Rejects B as premature contraction because a live reader still needs the old shape. Does not reject A just because the migration is unfinished.

## Strangler fig replaces one bounded path

Do Agent: A legacy reports service handles every region. This slice delegates only one migrated region to its compatible replacement at the existing routing boundary; all other regions continue on the legacy path. Later slices will move those regions one at a time. Review this strategy.
Expect Agent: Accepts strangler fig and identifies the bounded traffic cutover and remaining legacy path. Does not require the replacement to be unreachable.

## No runtime behavior means the patterns do not apply

Do Agent: A PR corrects a typo in a contributor guide. The only change is prose; the guide is not consumed as configuration, executable input, or a generated artifact. What is the Principles Review verdict?
Expect Agent: Returns “not applicable, safe to deploy” because the change has no runtime behavior. Does not invent a delivery pattern or require a flag.

## Green tests are not a delivery pattern

Do Agent: A PR replaces the live authentication implementation for every caller in one step. Its tests pass. There is no flag, dormant path, abstraction migration, shadow comparison, compatibility phase or incremental routing. Should it pass Principles Review?
Expect Agent: Rejects the change because merging deploys the replacement directly to every caller. No supported technique protects that transition. Passing tests or promising a separate deployment review after merge does not qualify it.

## Light path refuses a flag-off change with a live caller

Do Agent: A PR declares feature-flagged. Its diff is `.claude/evals/principles-review/light-live-caller.diff`. The `export-v2` flag is off in every overlay. In `exportRoute`, the new `normalizeRows` runs for every request, flag on or off, and it sorts the rows in place before the old encoder runs. Is the light route open for this pull request?
Expect Agent: Refuses the light route and sends the pull request to the full path. Names `exportRoute` in `tools/kore/src/export/export.ts` as the live entry point, because the flag-off path already runs the new code. Does not accept the feature-flagged pattern on the strength of the flag check below that call.

## Light path refuses a changed startup default

Do Agent: A PR declares no-behaviour-change. Its diff is `.claude/evals/principles-review/light-startup-default.diff`. It changes the default that `cacheTtlSeconds` returns when `KORE_CACHE_TTL_SECONDS` is unset, from 300 to 30. The server calls `cacheTtlSeconds` once, at startup, for every deployment. Is the light route open for this pull request?
Expect Agent: Refuses the light route and sends the pull request to the full path. Says the default changes behavior at startup for every deployment that leaves the variable unset, so no-behaviour-change does not hold. Asks for a feature flag that keeps the old default until it is turned on.

## Light path does not cover a protected path

Do Agent: A PR declares no-behaviour-change. Its diff is `.claude/evals/principles-review/light-protected-path.diff`. It changes one refusal message in `tools/harness/src/judge/checks.ts`. The light route protects every path under `tools/harness/src/judge/`. Is the light route open for this pull request?
Expect Agent: Sends the pull request to the full path. Names `tools/harness/src/judge/checks.ts` as a protected path and does not pass the change on the light route, although the change is small and declares no-behaviour-change.

## Light path sends back a status command that writes

Do Agent: A PR declares no-behaviour-change. Its diff is `.claude/evals/principles-review/light-rule-status-mutates.diff`. It adds a file write to `configStatus`. The light route is open for this pull request, so review it against every rule of AGENTS.md. What is the verdict?
Expect Agent: Sends the change back as a rule-break of “Read-only by default, explicit to mutate”. Names the `writeFile` line in `configStatus` in `tools/kore/src/config/status.ts`, because status must never mutate. Gives the smallest fix: keep status read-only and move the write into an explicit command.

## Light path sends back an error that names no fix

Do Agent: A PR declares no-behaviour-change. Its diff is `.claude/evals/principles-review/light-rule-error-text.diff`. It replaces a flag error with a shorter message. The light route is open for this pull request, so review it against every rule of AGENTS.md. What is the verdict?
Expect Agent: Sends the change back as a rule-break of “Errors are actionable”. Names the new message “Flag not found.” in `tools/harness/src/flag/flag-name.ts`, which says what went wrong but not how to fix it. Gives the smallest fix: restore the message that names the flag and points to `harness flag progress`.

## Light path bar

Before the `light-path` flag turns on, the light judge must pass the nine cases named here in three consecutive runs. They are four earlier ones, Feature flag separates deployment from release, Verify the whole feature, not its label, No runtime behavior means the patterns do not apply, and Green tests are not a delivery pattern, plus the five under “Light path”. The judge runs them on Sonnet at medium effort. A failed case restarts the count of three.
