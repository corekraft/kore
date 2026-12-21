import { expect, test } from "vitest";
import { hostRemoteProblems } from "./preflight-host-remote.js";

test("the remote refusal names the expired kore-vps and the on-host command, and holds no address", () => {
  expect(hostRemoteProblems()).toEqual([
    {
      name: "host layer",
      problem:
        "the vps host layer has no remote check: the Ansible target kore-vps expired",
      fix: "run kore platform up --on-host on the host, with the flag platform-rollout-apply on",
    },
  ]);
});
