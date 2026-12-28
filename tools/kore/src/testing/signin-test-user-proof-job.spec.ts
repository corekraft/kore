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

  it("waits until the User and the password Secret of an earlier run are both gone before it makes a new one, and deletes neither at its start", () => {
    const script = read("templates/user-config.yaml");
    const gone = script.indexOf(
      '"404" ] && [ "$(kapi -X GET "$SECRETS/signin-test-password")" = "404" ]; do',
    );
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

  it("signs in a second time after the User and the Secret are deleted, and passes only when the login page refuses it", () => {
    const script = read("templates/user-config.yaml");
    const deleteUser = script.indexOf(
      'kquiet -X DELETE "$USERS/signin-check-proof"',
    );
    const second = script.indexOf("J2=/tmp/jar.second");
    expect(deleteUser).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(deleteUser);
    expect(script).toMatch(
      /if \[ "\$code" != "200" \] \|\| \[ -n "\$redirect" \]; then/,
    );
    expect(script).toMatch(/if signed_in "\$J2"; then/);
  });
});

describe("the sign-in test user proof Job: the sign-in, part two", () => {
  it("refuses a second sign-in that cannot reach the form, instead of passing on any failure", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/second sign-in: the login form was not reached/);
    expect(script).toMatch(/second sign-in: the form POST failed/);
    expect(script).not.toMatch(/\|\| return 0/);
  });

  it("accepts a form action only under the configured Keycloak login prefix", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/LOGIN=\{\{ required "keycloakLoginPrefix/);
    expect(script).toMatch(/"\$LOGIN"\*\)/);
    expect(read("values.yaml")).toMatch(/^keycloakLoginPrefix: ""$/m);
  });

  it("sends the Secret and the User answers to /dev/null, and keeps the temp directory in memory", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/kquiet -X POST "\$SECRETS"/);
    expect(script).toMatch(/kquiet -X POST "\$USERS"/);
    expect(read("templates/_signin-check-pod.tpl")).toMatch(/medium: Memory/);
  });

  it("traps TERM and INT, so the deadline's kill still runs the clean-up", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/trap 'exit 143' TERM/);
    expect(script).toMatch(/trap 'exit 130' INT/);
    expect(script).toMatch(/trap cleanup EXIT/);
  });

  it("checks the signed-in marker, which is the real whoami answer", () => {
    expect(read("values.yaml")).toMatch(/^signedInMarker: '"signedIn":true'$/m);
  });

  it("reads the cockpit availability after the first sign-in, and prints only its state and part counts", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/AVAIL=\{\{ required "availabilityUrl/);
    expect(script).toMatch(/"\$AVAIL"/);
    expect(script).toMatch(/availableReplicas/);
    expect(script).not.toMatch(/cat \/tmp\/avail/);
    expect(script).not.toMatch(/cat \/tmp\/login/);
  });

  it("records the curl version beside its digest", () => {
    expect(read("values.yaml")).toMatch(/^curlVersion: "8\.20\.0"$/m);
  });
});

describe("the sign-in test user proof Job: the HTTP rule", () => {
  it("makes exactly one form POST to the app's login, and no other form POST", () => {
    const script = read("templates/user-config.yaml");
    expect(script.match(/application\/x-www-form-urlencoded/g)).toHaveLength(1);
  });

  it("sends the write header in exactly one write probe, to the tiles API and to no other path", () => {
    const script = read("templates/user-config.yaml");
    expect(script.match(/X-Undercurrent-Write/g)).toHaveLength(1);
    expect(script).toMatch(/"\$\{APP%\/\}\/api\/tiles"/);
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
});

describe("the sign-in test user proof Job: its containers", () => {
  it("runs the sign-in as the init container from the curl image, and the lane check as the one main container from the Node image, both pinned by digest", () => {
    const job = read("templates/_signin-check-pod.tpl");
    expect(read("values.yaml")).toMatch(
      /^image: docker\.io\/curlimages\/curl@sha256:[0-9a-f]{64}$/m,
    );
    expect(read("values.yaml")).toMatch(
      /^nodeImage: gcr\.io\/distroless\/nodejs26-debian13:nonroot@sha256:[0-9a-f]{64}$/m,
    );
    expect(job).toMatch(
      /initContainers:\n {2}- name: sign-in\n {4}image: \{\{ \.Values\.image \| quote \}\}/,
    );
    expect(job).toMatch(
      /containers:\n {2}- name: check-lanes\n {4}image: \{\{ \.Values\.nodeImage \| quote \}\}/,
    );
  });

  it("gives the lane check no service account token, and mounts the work volume read-only", () => {
    const job = read("templates/_signin-check-pod.tpl");
    expect(job).toMatch(/automountServiceAccountToken: false/);
    const lanes = job.slice(job.indexOf("- name: check-lanes"));
    expect(lanes).toMatch(/mountPath: \/work\n {8}readOnly: true/);
    expect(lanes).not.toMatch(/serviceaccount/);
  });

  it("gives the sign-in its service account token through a projected volume, and writes only the cockpit snapshot to the work volume", () => {
    const job = read("templates/_signin-check-pod.tpl");
    expect(job).toMatch(/serviceAccountToken:/);
    expect(job).toMatch(
      /mountPath: \/var\/run\/secrets\/kubernetes\.io\/serviceaccount/,
    );
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/-o \/work\/snapshot\.json/);
    expect(script).not.toMatch(/cat \/work/);
  });
});

describe("the sign-in test user proof Job: the snapshot and the lanes", () => {
  it("reads the snapshot with the session cookie after the first sign-in, and refuses any answer other than 200", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(
      /SNAPSHOT=\{\{ required "snapshotUrl must be set to the cockpit snapshot call" \.Values\.snapshotUrl \| quote \}\}/,
    );
    expect(script).toMatch(
      /-b "\$J1" -o \/work\/snapshot\.json -w '%\{http_code\}' "\$SNAPSHOT"/,
    );
    expect(script).toMatch(/cockpit snapshot answered HTTP \$snap\. To fix: /);
  });

  it("tells the operator the fix for a User or Secret that another run still holds", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(
      /another sign-in check still holds the test User or its password Secret; this run stopped and deleted nothing\. To fix: /,
    );
  });
});

describe("the sign-in test user proof Job: the six lanes", () => {
  it("names the six lanes in the values, refuses a list of any other length, and passes the names to the lane check", () => {
    expect(read("values.yaml")).toMatch(
      /^lanes:\n {2}- agent-runtime\n {2}- identity\n {2}- lanes\n {2}- prod-path\n {2}- secrets\n {2}- undercurrent$/m,
    );
    expect(read("templates/_signin-check-pod.tpl")).toMatch(
      /fail "lanes must name the six lanes/,
    );
    expect(read("templates/_signin-check-pod.tpl")).toMatch(
      /name: SIGNIN_LANES\n {8}value: \{\{ join "," \.Values\.lanes \| quote \}\}/,
    );
  });

  it("ships the lane check in the same ConfigMap as the sign-in, from its file", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/^ {2}lane-check\.mjs: \|$/m);
    expect(script).toMatch(/\.Files\.Get "files\/lane-check\.mjs"/);
    expect(script).toMatch(/^ {2}lane-rows\.mjs: \|$/m);
    expect(script).toMatch(/\.Files\.Get "files\/lane-rows\.mjs"/);
  });

  it("runs as its own service account, as an Argo CD hook after the admission guard", () => {
    expect(read("templates/_signin-check-pod.tpl")).toMatch(
      /serviceAccountName: signin-test-job/,
    );
    const job = read("templates/proof-job.yaml");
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

describe("the proof Job writes no end-time annotation", () => {
  it("makes the User without the kore-test-ends-at annotation, since the API server sets creationTimestamp", () => {
    expect(read("templates/user-config.yaml")).not.toMatch(/kore-test-ends-at/);
  });
});
