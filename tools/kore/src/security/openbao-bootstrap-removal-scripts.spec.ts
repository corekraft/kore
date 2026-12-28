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

  test("keep the warnings of each login out of the token, which is read from stdout alone", () => {
    const lines = loginLines(removalScript);
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line).not.toContain("2>&1");
      expect(line).toContain("-field=token");
    }
  });
});
