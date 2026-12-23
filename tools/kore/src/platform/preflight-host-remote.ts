import type { MissingPrerequisite } from "./preflight-message.js";

export function hostRemoteProblems(): MissingPrerequisite[] {
  return [
    {
      name: "host layer",
      problem:
        "the vps host layer has no remote check: the Ansible target kore-vps expired",
      fix: "run kore platform up --on-host on the host, with the flag platform-rollout-apply on",
    },
  ];
}
