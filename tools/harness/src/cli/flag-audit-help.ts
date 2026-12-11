import type { CommandHelp } from "../runtime/index.js";

export const auditHelp: CommandHelp = {
  purpose:
    "Checks every flag that is on in any environment overlay for its recorded proof. An overlay is matched by its name. When the local overlay turns flag-proof-kube-context on (off by default), an overlay is matched by its name and by its kubeContext (vps by kore-vps), so a live run recorded under either counts; the kubeContext counts only when it is not REQUIRED, is not the name of a different overlay, and no other overlay sets it. A run under any other environment does not count. It fails when a flag is on with no confirmed verification outcome, from a live run or an owner waiver, and names each flag that rests on a waiver rather than a live run. In a production environment (ADR 0147) a waiver does not count, so a flag on there that rests on one fails. A harness flag that is on in local with no outcome is listed as measuring, not as a failure: local turns it on to measure it. Leaving local still needs the outcome. kb-check reports the same flags as warnings (ADR 0080).",
  when: "Before a release, or when kb-check warns about a flag, to find flags that are on without proof.",
  whenNot:
    "To turn a flag on: use flag activate, which refuses without proof. To read the recorded outcome itself: use idea show for the idea that holds it.",
  flags: {
    vps: "The vps-limited audit: every flag that is on in the vps overlay with no live-run outcome. An owner waiver does not count. Its mode is the vps-flag-proof guardrail's: in audit mode each flag is a warning and the command exits 0; in enforce mode it exits 1.",
  },
  examples: [
    {
      command: "harness flag audit",
      shows:
        "Flag audit passed: no flag is on without proof, with a line for each flag that rests on an owner waiver",
    },
    {
      command: "harness flag audit --vps",
      shows:
        "warning lines on stderr, each naming a true vps flag with no live-run outcome and the fix, with exit 0 while vps-flag-proof is in audit",
    },
    {
      command: "harness flag audit --json",
      shows:
        "unproven, waived and measuring as one JSON object: on stdout when the audit passes, on stderr with exit 1 when it fails",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "no flag is on without proof; a flag under an owner waiver, or a harness flag measured in local, is listed and does not fail. With --vps, also when a vps flag lacks a live run while vps-flag-proof is in audit mode",
    },
    {
      code: 1,
      meaning:
        "at least one flag is on with no verification outcome; each is named on stderr with the step to fix it. With --vps, also when a vps flag lacks a live run and vps-flag-proof is in enforce mode",
    },
    {
      code: 2,
      meaning: "a flag the command does not declare",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads each environment overlay, the idea records and the guardrail inventory; writes nothing",
  },
  seeAlso: ["flag activate", "idea show", "guardrail status"],
};
