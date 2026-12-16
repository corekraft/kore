# Try it, then observe it

Kore tests each change in two phases. This applies to Kore and to each app that
Kore hosts. Automated tests run before both phases and replace neither.

1. **Try it.** Run the application and use the change as its user does. This
   phase is complete when the ticket holds the proof: the version, the
   environment, the action and the result. The proof of a screen includes a
   screenshot.
2. **Observe it.** The control group is the users who do not have the change.
   At each rollout stage, compare the users who have the change with that group.
   [A change activates in stages, each on proof](../platform/change-activates-in-stages.md)
   gives the stages.
   A stage is complete when the ticket answers each question with evidence:
   - Does the change work for the users who have it?
   - Did nothing change for the control group?
   - At a percentage of the users, is there an anomaly that the control group
     does not show?

These answers give the confidence to activate the change for all users.

**The proof removes ambiguity.** The run shows what the change does. A diagram
shows what changed and where it sits. The ticket stays open until it holds the
proof. A ticket closes at the merge only when the merge itself delivers the
outcome, for example a change to docs.

**A restore drill is the test of a backup.** Try the restore in a
scratch copy, then observe that the data agrees with the record of the backup
([Restore drills prove each backup](../safety/restore-drills-prove-each-backup.md)).

Part of the [Testing principles](README.md).
