# Restore drills prove each backup

Agents have full autonomy over data because Kore can bring the data back. A
backup earns that trust only when a restore drill proves it. This rule applies
to each Kore platform component and to each app that Kore hosts.

- Each claim that keeps its data has a backup.
- A restore drill restores a real backup into a scratch copy. It compares the
  restored data with the record of the backup, and it measures the time.
- Drills run on a schedule, without a person. Kore records each result.
- The proof expires. A backup is restorable only while its last drill is recent
  and passed. The
  [data-protection glossary](../../domains/data-protection/GLOSSARY.md) defines
  a restorable backup.
- Before an action deletes or overwrites data, a gate checks that the backup is
  restorable. If it is, the agent continues on its own. If it is not, the gate
  refuses the action.
- Exception until 2027-01-31, on kore-local and kore-nonprod only: no backup covers the store and the database of Agent Substrate. See [Kore installs Agent Substrate from unchanged copies of its upstream files](../../domains/agent-runtime/decisions/0368-kore-installs-agent-substrate-from-unchanged-copies-of-its-upstream-files.md).
- Exception until 2027-01-31, on kore-nonprod only: no backup covers the records of agent-runtime. See [agent-runtime runs on kore-nonprod as a platform component with one replica, for a limited time](../../domains/agent-runtime/decisions/0363-agent-runtime-runs-on-kore-nonprod-as-a-platform-component-with-one-replica-for-a-limited-time.md).

- Exception until 2027-02-26, on kore-nonprod only and for kore-local (the standing environment and a throwaway proof run) with made-up data only: the transcript volume of agent-runtime has one disk and no copy. See [For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26](../../domains/agent-runtime/decisions/0416-for-a-limited-time-agent-runtime-keeps-the-command-transcript-of-an-agent-sandbox-with-no-mark-on-its-own-volume-on-kore-nonprod-only-until-2027-02-26.md).

- Exception until 2027-02-26, on kore-nonprod only and for kore-local (the standing environment and a throwaway proof run) with made-up data only: the 14-day deletion of a transcript of the transcript volume of agent-runtime runs with no gate, because no backup of that volume exists. See [For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26](../../domains/agent-runtime/decisions/0416-for-a-limited-time-agent-runtime-keeps-the-command-transcript-of-an-agent-sandbox-with-no-mark-on-its-own-volume-on-kore-nonprod-only-until-2027-02-26.md).

Part of the [Safety principles](README.md).
