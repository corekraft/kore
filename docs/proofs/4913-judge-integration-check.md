# Report: the judge refuses a head whose integration check is not green

Status: **pending**. No live read has recorded a verdict yet. The pending read runs on the head that pushed this line, as a second attempt, while its `integration` check is still running.

This report carries the live proof of [judge-integration-check refuses a head whose integration check is not green](../ideas/0219-judge-integration-check-refuses-a-head-not-green.md). The proof's issue is [judge-integration-check refuses a head whose integration check is not green](https://github.com/corekraft/kore/issues/4913).

## What the proof reads

The proof runs `judge precheck` on one pull request head, twice:

1. While the `integration` check is pending. The precheck names the integration check and refuses the head.
2. After the `integration` check passes on that same head. The precheck reads the CI check as pass.

The flag `judge-integration-check` is read from the local overlay of the bundle that runs the precheck. The proof runs that bundle with the flag on, in a throwaway worktree. A control runs the same precheck with the flag off.

## Verdict

| Read | Verdict |
| --- | --- |
| Pending integration check | pending |
| Passed integration check, same head | pending |
| Control, flag off | pending |

A read whose check never runs stays pending, never a pass.
