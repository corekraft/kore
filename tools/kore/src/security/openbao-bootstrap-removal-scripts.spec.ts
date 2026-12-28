import { describe, expect, test } from "vitest";
import {
  ordinaryScript,
  removalScript,
} from "./openbao-bootstrap-removal-scripts.js";

function loginLines(script: string): string[] {
  return script
    .split("\n")
    .filter((line) => line.includes("auth/bootstrap/login"));
}

describe("the bootstrap login scripts", () => {
  test("give the login token to bao on stdin, never as an argument", () => {
    expect(removalScript).toContain("jwt=-");
    expect(removalScript).not.toContain('jwt="$JWT"');
    expect(ordinaryScript("kore-credential-provider")).toContain("jwt=-");
    expect(ordinaryScript("kore-credential-provider")).not.toContain(
      'jwt="$JWT"',
    );
  });

  test("prove the removal by reading the sanitized state with the old token, before the disable and after it", () => {
    const reads = removalScript
      .split("\n")
      .filter((line) => line.includes("sys/config/state/sanitized"));
    expect(reads).toHaveLength(2);
    for (const line of reads) {
      expect(line).toContain("BAO_TOKEN=$old_token");
    }
    expect(removalScript.indexOf(reads[0] ?? "")).toBeLessThan(
      removalScript.indexOf("auth disable bootstrap"),
    );
    expect(removalScript.indexOf(reads[1] ?? "")).toBeGreaterThan(
      removalScript.indexOf("auth disable bootstrap"),
    );
  });

  test("never proves the removal with token lookup, which a live token of this role cannot pass", () => {
    expect(removalScript).not.toContain("token lookup");
  });

  test("keep the warnings of each login out of the token, which is read from stdout alone", () => {
    const lines = loginLines(removalScript);
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line).not.toContain("2>&1");
      expect(line).toContain("-field=token");
    }
  });
});
