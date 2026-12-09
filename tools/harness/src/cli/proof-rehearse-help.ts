import type { CommandHelp } from "../runtime/index.js";

export const proofRehearseHelp: CommandHelp = {
  purpose:
    "Rehearses one flag at the head commit, locally: runs the tests named with --test in a checkout of the head; renders the head with the flag off and compares that render with main's, object by object; renders main twice, from the same checkout and with the same locks, and leaves out of that comparison only the field values that differ between those two renders of main, a leaf at the same path of the same object in both renders and in the flag-off render. The set is derived on every run, nothing is hard-coded, and the output and the record name each field left out by its object and field path, never a value. An added, missing or moved object, an added key, a missing key, a moved key or a changed list length is never left out and fails the rehearsal. A field left out is not checked: a change to its value does not show in this comparison, and the renders redact Secret data, so a change to a Secret's data does not show either. The head is then rendered with the flag on; then writes the rehearsal's evidence record under .kore/rehearsal, tied to the head SHA. The render is kore's cluster-free offline render, which renders charts with helm template and skips raw manifest components and gated-off components, so the comparison covers charts only; the record and the output say so. Every render takes the two platform locks the install takes, so the delivery values compose: the platform chart lock is main's, fetched with kore local fetch-lock --commit <main> from its charts-main artifact, and the template lock is the latest release's template-images.lock.json, fetched with gh release download. A lock that cannot be obtained refuses the rehearsal before anything runs, and the refusal names the lock and the command that supplies it. When the built kore CLI takes --throwaway-admin-password-stdin, every render of the rehearsal gets the same random throwaway Grafana admin password on stdin, never on argv or disk; the output says whether it gave one.",
  when: "When a flag is ready to be proven live, before its slot on kore-vps: a passing rehearsal at the same head commit is the condition for that slot.",
  whenNot:
    "When the flag applies to no local environment (its applies list leaves out local, so the command refuses), when a --test reaches a cluster such as kubectl, helm or kore local, or when the work is not committed: the rehearsal runs at the head commit only and never on a cluster.",
  flags: {
    test: "One command that runs one of the flag's tests, as a shell line, in a checkout of the head that has no installed dependencies, so a command that needs them installs them first. Repeatable, in the order given. Required: with none, the command refuses and runs nothing.",
  },
  operand:
    "The flag's name, as the flag manifest declares it, such as ingress-agentgateway.",
  examples: [
    {
      command:
        "harness proof rehearse ingress-agentgateway --test 'npx vitest run src/proof'",
      shows:
        "the named test's exit code at the head, the flag-off render compared with main's (charts only), the flag-on render's result, and the evidence record's path; exit 0 when every part passes",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "every part passed: each --test exited 0, the flag-off render is identical to main's apart from the fields left out, the two renders of main agree apart from the fields they vary in, and the flag-on render completed. The evidence record is written.",
    },
    {
      code: 1,
      meaning:
        "refused before anything ran (no --test, a test that reaches a cluster or the guard would block, a flag the manifest does not declare or that applies to no local environment, a flag not written false in local's overlay, uncommitted changes, a kore that is not built, a built kore CLI that cannot print its usage (rebuild with npm --prefix tools/kore run build), no origin/main, or a platform lock that cannot be obtained), or a part failed: a test exited non-zero, the flag-off render differs from main, the two renders of main differ, or the flag-on render failed. A failed part is named, and the record is written when every part ran.",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "creates detached checkouts of the head and of origin/main under .kore/rehearsal, removes them again, runs the tests and the offline renders there, and writes one evidence record under .kore/rehearsal; it fetches the two platform locks read-only, with kore local fetch-lock and gh release download, into a directory under .kore/rehearsal that it removes again; it never changes a tracked file, never runs kubectl, helm install, k3d or tofu, and never touches a cluster",
  },
  seeAlso: ["pr evidence", "flag audit"],
};
