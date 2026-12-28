import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const chart = new URL(
  "../../../../infra/charts/signin-test-user/",
  import.meta.url,
);

function read(path: string): string {
  return readFileSync(new URL(path, chart), "utf8");
}

describe("the sign-in test user check: the write probe", () => {
  it("sends one write to the tiles API with the session cookie, the write header and an empty body", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(
      /write=\$\(curl -s --cacert "\$CA" -b "\$J1" -o \/dev\/null -w '%\{http_code\}' -X POST -H 'Content-Type: application\/json' -H 'X-Undercurrent-Write: 1' --data-binary '\{\}' "\$\{APP%\/\}\/api\/tiles"\)/,
    );
  });

  it("sends the write probe only after the first sign-in, and before the User is deleted", () => {
    const script = read("templates/user-config.yaml");
    const signedIn = script.indexOf('echo "first sign-in: signed in"');
    const probe = script.indexOf('/api/tiles"');
    const deleted = script.indexOf(
      'echo "the User and the password Secret are deleted"',
    );
    expect(signedIn).toBeGreaterThan(-1);
    expect(probe).toBeGreaterThan(signedIn);
    expect(deleted).toBeGreaterThan(probe);
  });

  it("passes only on status 403 when the refusal is expected, and prints each other status as a FAIL line", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/if \[ "\$EXPECT_WRITE_REFUSAL" = "true" \]; then/);
    expect(script).toMatch(/if \[ "\$write" != "403" \]; then/);
    expect(script).toMatch(
      /echo "FAIL write refusal: HTTP \$write, not 403\. To fix: /,
    );
    expect(script).toMatch(/echo "write refusal: HTTP 403"/);
  });

  it("prints the status and checks nothing when the refusal is not expected yet", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/echo "write refusal: HTTP \$write, not checked"/);
  });

  it("reads expectWriteRefusal from the values, true by default and false in the local values", () => {
    expect(read("templates/user-config.yaml")).toMatch(
      /EXPECT_WRITE_REFUSAL=\{\{ \.Values\.expectWriteRefusal \| quote \}\}/,
    );
    expect(read("values.yaml")).toMatch(/^expectWriteRefusal: true$/m);
    expect(
      readFileSync(
        new URL(
          "../../../../infra/environments/local/values/signin-test-user.yaml",
          import.meta.url,
        ),
        "utf8",
      ),
    ).toMatch(/^expectWriteRefusal: false$/m);
  });

  it("names the cockpit snapshot in the local values, which the check requires once it is on", () => {
    expect(
      readFileSync(
        new URL(
          "../../../../infra/environments/local/values/signin-test-user.yaml",
          import.meta.url,
        ),
        "utf8",
      ),
    ).toMatch(
      /^snapshotUrl: "https:\/\/undercurrent\.canary\.kore\.internal\/api\/cockpit\/snapshot"$/m,
    );
  });
});
