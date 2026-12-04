export function loopProofBrief(flag: string, provenance = false): string {
  return [
    `Prove the flag ${flag} live on this host, unattended. This is the scheduled live proof of ADR 0215 for the local environment. You only run the proof and report it: record no outcome, turn no flag on, commit nothing and open no pull request. The tick does those from your report.`,
    `Find the idea whose record names flag ${flag} and environment local (search docs/ideas, or run \`harness idea list\`). Its text says how the flag is proven.`,
    `Rehearse first: \`harness proof rehearse ${flag} --test <the flag's test>\`. Run nothing live unless the rehearsal passes at your head.`,
    "Right before you prune, read `$HOME/.kore/locks/host-lease.lock` (under `KORE_HOST_ROOT` instead of `HOME` when that is set). If it exists and `ps -p <its pid>` shows the process running, another live run holds the host: do not prune: end with result failed, and name the holder's pid and acquiredAt as the cause.",
    "Then start from a fresh profile: `kore local down --environment local --prune`, then `kore local up --environment local`, which takes the host lease. Never pass `--purge-data`; if the prune refuses because data is retained, that refusal is the cause of a failed run.",
    "Run the flag's proof. Never dispatch live.yml or the nightly, and never reach kore-vps.",
    "End with `session report` and a summary file that holds one field per line:",
    "result: confirmed, refuted or failed (failed means the proof could not run)",
    "idea: <the idea's number>",
    "commit: <the full 40-character SHA of the head you proved>",
    "evidence: <the run's log or ledger reference>",
    "summary: <what was observed>",
    ...(provenance ? ["path: <the flagged path the run exercised>"] : []),
    "For a failed run, add the cause in plain words: the failing step and what it reported or was waiting for, never only that something timed out.",
  ].join("\n");
}
