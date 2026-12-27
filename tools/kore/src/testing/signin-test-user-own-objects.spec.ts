import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const chart = new URL(
  "../../../../infra/charts/signin-test-user/",
  import.meta.url,
);

function read(path: string): string {
  return readFileSync(new URL(path, chart), "utf8");
}

describe("the sign-in test user check: another run of the check", () => {
  it("deletes a User or a Secret only when this run created it, so it never removes another run's object", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/^ {4}made_user=0$/m);
    expect(script).toMatch(/^ {4}made_secret=0$/m);
    expect(script).toMatch(/if \[ "\$made_user" = "1" \]; then/);
    expect(script).toMatch(/if \[ "\$made_secret" = "1" \]; then/);
  });

  it("marks a User or a Secret as its own only after the create answers 201", () => {
    const script = read("templates/user-config.yaml");
    const userCreated = script.indexOf('the User was not created, HTTP $code"');
    const secretCreated = script.indexOf(
      'the password Secret was not created, HTTP $code"',
    );
    expect(script.indexOf("made_user=1")).toBeGreaterThan(userCreated);
    expect(script.indexOf("made_secret=1")).toBeGreaterThan(secretCreated);
  });

  it("does not delete the User or the Secret at its start, and waits for both to be gone", () => {
    const script = read("templates/user-config.yaml");
    expect(script).not.toMatch(
      /kquiet -X DELETE "\$USERS\/signin-check-proof" >\/dev\/null\n {4}kquiet -X DELETE "\$SECRETS\/signin-test-password" >\/dev\/null\n {4}i=0/,
    );
    expect(script).toMatch(/kapi -X GET "\$SECRETS\/signin-test-password"/);
    expect(script).toMatch(
      /another sign-in check still holds the test User or its password Secret; this run stopped and deleted nothing/,
    );
  });

  it("clears its own flag only once the User is confirmed gone, and once the Secret is deleted, so the clean-up never deletes a later run's object", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(
      /done\n {4}made_user=0\n {4}kquiet -X DELETE "\$SECRETS\/signin-test-password" >\/dev\/null\n {4}made_secret=0\n {4}echo "the User and the password Secret are deleted"/,
    );
  });
});
