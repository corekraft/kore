import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const chart = new URL(
  "../../../../infra/charts/signin-test-user/",
  import.meta.url,
);

function read(path: string): string {
  return readFileSync(new URL(path, chart), "utf8");
}

function waveOfDocument(name: string, kind: string): number {
  const document = read(`templates/${name}`)
    .split(/^---$/m)
    .find((part) => new RegExp(`^kind: ${kind}$`, "m").test(part));
  return Number(/sync-wave": "(\d+)"/.exec(document ?? "")?.[1]);
}

describe("the sign-in test user proof Job: the sign-in and the Secret", () => {
  it("makes the password Secret before the User, so the User is never made without its password", () => {
    const script = read("templates/user-config.yaml");
    const secret = script.indexOf('"kind":"Secret"');
    const user = script.indexOf('"kind":"User"');
    expect(secret).toBeGreaterThan(-1);
    expect(user).toBeGreaterThan(secret);
  });

  it("clears any leftover User and Secret of an earlier run, and waits until the User is gone before it makes a new one", () => {
    const script = read("templates/user-config.yaml");
    const gone = script.indexOf('"404"');
    const create = script.indexOf('"kind":"Secret"');
    expect(gone).toBeGreaterThan(-1);
    expect(create).toBeGreaterThan(gone);
  });

  it("makes the password from the system random source, 40 characters and at least 32", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(
      /head -c 4096 \/dev\/urandom \| tr -dc 'A-Za-z0-9' \| head -c 40/,
    );
    expect(script).toMatch(/-lt 32/);
  });

  it("proves the sign-in by the signed-in marker of the whoami call, not by a token", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/grep -q "\$MARK"/);
    expect(read("values.yaml")).toMatch(/^signedInMarker: '"signedIn":true'$/m);
  });

  it("signs in a second time after the User and the Secret are deleted, and that second sign-in must be refused", () => {
    const script = read("templates/user-config.yaml");
    const deleteUser = script.indexOf(
      'kapi -X DELETE "$USERS/signin-check-proof"',
    );
    const second = script.indexOf("signin second");
    expect(deleteUser).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(deleteUser);
    expect(script).toMatch(/second sign-in: signed in, which must not happen/);
  });
});

describe("the sign-in test user proof Job: the HTTP rule", () => {
  it("makes exactly one form POST to the app's login, and that is its only non-GET call to the app", () => {
    const script = read("templates/user-config.yaml");
    expect(script.match(/application\/x-www-form-urlencoded/g)).toHaveLength(1);
  });

  it("sends no write header to any app", () => {
    expect(read("templates/user-config.yaml")).not.toMatch(
      /X-Undercurrent-Write/i,
    );
  });

  it("reads no token endpoint and makes no password grant", () => {
    const script = read("templates/user-config.yaml");
    expect(script).not.toMatch(/grant_type=password/);
    expect(script).not.toMatch(/protocol\/openid-connect\/token/);
    expect(script).not.toMatch(/client_id=admin-cli/);
  });

  it("puts the password only into the login form body, read from stdin, never into a URL or an argument", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(
      /printf 'username=%s&password=%s&credentialId=' kore-signin-test-proof "\$PW" \| curl/,
    );
    expect(script).not.toMatch(/https?:\/\/[^\n]*\$PW/);
    expect(script).not.toMatch(/-d "[^"]*\$PW/);
  });
});

describe("the sign-in test user proof Job: what it prints and runs with", () => {
  it("prints no password, no token, and no shell trace; decodes no Secret value", () => {
    const script = read("templates/user-config.yaml");
    expect(script).not.toMatch(/echo[^\n]*\$PW/);
    expect(script).not.toMatch(/echo[^\n]*\$\(cat \$SA\/token\)/);
    expect(script).not.toMatch(/set -x/);
    expect(script).not.toMatch(/base64/);
    expect(script).not.toMatch(/get secret[^\n]*-o\s*(yaml|json)/);
  });

  it("runs one container from an approved image pinned by digest, which has curl", () => {
    expect(read("values.yaml")).toMatch(
      /^image: docker\.io\/curlimages\/curl@sha256:[0-9a-f]{64}$/m,
    );
    expect(read("templates/proof-job.yaml")).not.toMatch(/initContainers:/);
  });

  it("runs as its own service account, as an Argo CD hook after the admission guard", () => {
    const job = read("templates/proof-job.yaml");
    expect(job).toMatch(/serviceAccountName: signin-test-job/);
    expect(job).toMatch(/"argocd\.argoproj\.io\/hook": "Sync"/);
    expect(waveOfDocument("proof-job.yaml", "Job")).toBeGreaterThan(
      waveOfDocument("guard.yaml", "KoreSigninUserGuard"),
    );
  });

  it("refuses to render without the app's public address", () => {
    expect(read("templates/user-config.yaml")).toMatch(
      /required "appUrl must be set/,
    );
  });

  it("names the platform realm by realmId, not by a realm reference", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/"realmId":"\{\{ \.Values\.realm \}\}"/);
    expect(script).not.toMatch(/realmIdRef/);
  });
});
