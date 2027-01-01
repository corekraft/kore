---
status: accepted
summary: The publish evaluation also holds an identityTest correction that names one full commit id, the path of one test file of that commit and the ticket. The correction supplies only the missing Identity-test line, the pattern stays the commit's own, and a commit that already has an Identity-test line is refused.
date: 2026-12-29
last-verified: 2026-12-29
---

# ADR 0473: A recorded correction can supply the missing Identity-test line of one commit

Accepted on 2026-12-29.

Refines: [A recorded correction sets the safety pattern of one commit, and the publish evaluation applies no other](0422-a-recorded-correction-sets-the-safety-pattern-of-one-commit-and-the-publish-evaluation-applies-no-other.md).

Source: [fix(kore): a recorded correction supplies the missing Identity-test line for commit cc4ecb99e7 so the Undercurrent signing range passes](https://github.com/corekraft/kore/issues/9736)

## Context

Commit [cc4ecb99e751ea665983b44a575dc64ee409974e](https://github.com/corekraft/kore/commit/cc4ecb99e751ea665983b44a575dc64ee409974e) is on main. It is [build(undercurrent): move the page server to Spring Boot 4.1.4 and a newer JDK base image](https://github.com/corekraft/kore/pull/9309). Its trailer names `no-behaviour-change` and it has no `Identity-test` line. The commit changes `apps/undercurrent/bff/build.gradle.kts`, a source file, and `apps/undercurrent/tests/bff-build.test.mjs`, a test file. The publish evaluation refuses a `no-behaviour-change` commit that changes a source file and has no `Identity-test` line, so every publish of the range that holds the commit fails. The commit stays in the range until a publish succeeds.

[A recorded correction sets the safety pattern of one commit, and the publish evaluation applies no other](0422-a-recorded-correction-sets-the-safety-pattern-of-one-commit-and-the-publish-evaluation-applies-no-other.md) holds corrections that name a wrong safety pattern and a right safety pattern. The safety pattern of this commit is right, so a correction of that form supplies nothing. The commit cannot be rewritten on main.

## Decision

The publish evaluation holds an `identityTest` entry in the same list of corrections. An entry names:

- the full 40 lower-case hex sha of one commit,
- the path of one test file of the app,
- the ticket that records the correction.

1. The entry supplies the `Identity-test` line of the commit with that exact sha only when the commit has no `Identity-test` line. The line still goes through every rule for it: the path is a test file and the commit adds or changes it. Any other path fails the evaluation.
2. An `identityTest` entry for a commit that already has an `Identity-test` line fails the evaluation and names the entry. The entry does not replace or overrule the line of the commit.
3. The entry changes no safety pattern. The pattern of the commit stays its own trailer, and the entry names no other pattern.
4. The eval report and the log name each correction they used: the correction, its commit and its ticket.
5. The list still fails closed. A short or repeated sha, an empty test path or an empty ticket fails the evaluation and names the entry. No commit trailer, app file, flag or environment variable can make a correction.
6. The entry applies to the head commit and to each commit of the range.

## Why one more recorded door

The missing `Identity-test` line is a wrong trailer too. The commit cannot change, and a correction of the safety pattern supplies no pattern because the pattern is right. One entry, for one commit, in the platform's own source, keeps the check whole and leaves a record of each use.

## Other ways considered

- Rewrite the commit on main to add the line. Main does not accept a rewrite of a published commit.
- Skip the `Identity-test` rule for the commit. The rule checks that a test file of the same change covers the source change, and that check is still right.
- Let the commit or an app file name its test path. An app could then supply its own line, which [A recorded correction sets the safety pattern of one commit, and the publish evaluation applies no other](0422-a-recorded-correction-sets-the-safety-pattern-of-one-commit-and-the-publish-evaluation-applies-no-other.md) refuses for a pattern correction.

## Consequences

- The range that holds the commit passes the publish evaluation when the commit adds or changes the named test file, and the report names the correction and its ticket.
- The entry is inert once a publish that holds the commit succeeds, because the commit then leaves the range. A later change may remove the entry.
- The images workflow runs `app-images.yml` at pin `bb91b02986f1e1b532c8539f3e4c0ecd833b8a54`. That pin holds this `identityTest` correction. It also holds the correction of [kore: the pull request check does not judge a new application flag against its safety pattern](https://github.com/corekraft/kore/issues/9275). That correction comes from [fix(images): a recorded correction sets the safety pattern of one commit](https://github.com/corekraft/kore/pull/9279). A later change moves the pin.
