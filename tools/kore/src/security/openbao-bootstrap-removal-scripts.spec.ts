import { describe, expect, test } from "vitest";
import {
  ordinaryScript,
  removalScript,
} from "./openbao-bootstrap-removal-scripts.js";

const names = {
  roles: ["kore-credential-provider"],
  policies: ["kore-suborgs"],
};

function loginLines(script: string): string[] {
  return script
    .split("\n")
    .filter((line) => line.includes("auth/bootstrap/login"));
}

describe("the bootstrap login scripts", () => {
  test("give the login token to bao on stdin, never as an argument", () => {
    const script = removalScript(names);
    expect(script).toContain("jwt=-");
    expect(script).not.toContain('jwt="$JWT"');
    expect(ordinaryScript("kore-credential-provider")).toContain("jwt=-");
    expect(ordinaryScript("kore-credential-provider")).not.toContain(
      'jwt="$JWT"',
    );
  });

  test("prove the removal by reading the sanitized state with the old token, before the disable and after it", () => {
    const script = removalScript(names);
    const reads = script
      .split("\n")
      .filter((line) => line.includes("sys/config/state/sanitized"));
    expect(reads).toHaveLength(2);
    for (const line of reads) {
      expect(line).toContain("BAO_TOKEN=$old_token");
    }
    expect(script.indexOf(reads[0] ?? "")).toBeLessThan(
      script.indexOf("auth disable bootstrap"),
    );
    expect(script.indexOf(reads[1] ?? "")).toBeGreaterThan(
      script.indexOf("auth disable bootstrap"),
    );
  });

  test("never proves the removal with token lookup, which a live token of this role cannot pass", () => {
    expect(removalScript(names)).not.toContain("token lookup");
  });

  test("keep the warnings of each login out of the token, which is read from stdout alone", () => {
    const lines = loginLines(removalScript(names));
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line).not.toContain("2>&1");
      expect(line).toContain("-field=token");
    }
  });

  test("read each named role and each named policy before the disable, so that one missing name stops the run first", () => {
    const script = removalScript(names);
    const disableAt = script.indexOf("auth disable bootstrap");

    expect(
      script.indexOf("auth/kubernetes/role/kore-credential-provider"),
    ).toBeLessThan(disableAt);
    expect(script.indexOf("sys/policies/acl/kore-suborgs")).toBeLessThan(
      disableAt,
    );
    expect(script).toContain('echo "role_kore-credential-provider_code=');
    expect(script).toContain('echo "policy_kore-suborgs_code=');
  });
});
