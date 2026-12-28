import { describe, expect, test } from "vitest";
import { removeOpenBaoBootstrapLogin } from "./openbao-bootstrap-removal.js";
import {
  repository,
  runnerWith,
} from "./openbao-bootstrap-removal-fixtures.js";

describe("removeOpenBaoBootstrapLogin, with names missing", () => {
  test("pauses without a disable when a role and a policy are missing, and names every missing path", async () => {
    const { runner } = runnerWith({
      "role_kore-suborgs_code": "2",
      "policy_kore-openbao-snapshot_code": "2",
    });

    const outcome = await removeOpenBaoBootstrapLogin(
      repository("kore-nonprod"),
      runner,
    );

    expect(outcome.status).toBe("paused");
    expect(outcome.message).toContain("auth/kubernetes/role/kore-suborgs");
    expect(outcome.message).toContain("sys/policies/acl/kore-openbao-snapshot");
  });
});
