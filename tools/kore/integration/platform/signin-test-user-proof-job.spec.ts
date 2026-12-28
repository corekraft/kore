import { describe, expect, it } from "vitest";
import {
  checkScriptOf,
  documentOf,
  renderRefusal,
  renderSignin,
  runCheck,
  timeout,
  waveOf,
} from "./signin-test-user-support.js";

function jobPod(rendered: string): Record<string, any> {
  return documentOf(rendered, "Job", "signin-check").spec.template.spec;
}

describe("the sign-in test user proof Job: the sign-in and the Secret", () => {
  it(
    "makes the password Secret before the User, so the User is never made without its password",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const secret = script.indexOf('"kind":"Secret"');
      const user = script.indexOf('"kind":"User"');
      expect(secret).toBeGreaterThan(-1);
      expect(user).toBeGreaterThan(secret);
    },
    timeout,
  );

  it(
    "waits until the User and the password Secret of an earlier run are both gone before it makes a new one, and deletes neither at its start",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const gone = script.indexOf(
        'if [ "$user_code" = "404" ] && [ "$secret_code" = "404" ]; then',
      );
      const create = script.indexOf('"kind":"Secret"');
      expect(gone).toBeGreaterThan(-1);
      expect(create).toBeGreaterThan(gone);
      const run = runCheck(script, {});
      const secretPost = run.calls.findIndex(
        (call) => call.includes("-X POST") && call.includes("/secrets"),
      );
      const firstDelete = run.calls.findIndex((call) =>
        call.includes("-X DELETE"),
      );
      expect(secretPost).toBeGreaterThan(-1);
      expect(firstDelete === -1 || firstDelete > secretPost).toBe(true);
    },
    timeout,
  );

  it(
    "makes the password from the system random source, 40 characters and at least 32",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(
        /head -c 4096 \/dev\/urandom \| tr -dc 'A-Za-z0-9' \| head -c 40/,
      );
      expect(script).toMatch(/-lt 32/);
    },
    timeout,
  );

  it(
    "proves the sign-in by the signed-in marker of the whoami call, which is signedIn true, and not by a token",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(/grep -q "\$MARK"/);
      expect(script).toContain('MARK="\\"signedIn\\":true"');
    },
    timeout,
  );

  it(
    "signs in a second time after the User and the Secret are deleted, and passes only when the login page refuses it",
    async () => {
      const script = checkScriptOf(await renderSignin());
      const deleteUser = script.indexOf(
        'kquiet -X DELETE "$USERS/signin-check-proof"',
      );
      const second = script.indexOf("J2=/tmp/jar.second");
      expect(deleteUser).toBeGreaterThan(-1);
      expect(second).toBeGreaterThan(deleteUser);
      expect(script).toMatch(
        /if \[ "\$code" != "200" \] \|\| \[ -n "\$redirect" \]; then/,
      );
      expect(script).toMatch(/state=\$\(session_of "\$J2"\) \|\| exit 1/);
      expect(script).toMatch(/if \[ "\$state" = "in" \]; then/);
    },
    timeout,
  );

  it(
    "refuses a second sign-in that cannot reach the form, instead of passing on any failure",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(/second sign-in: the login form was not reached/);
      expect(script).toMatch(/second sign-in: the form POST failed/);
      expect(script).not.toMatch(/\|\| return 0/);
    },
    timeout,
  );

  it(
    "accepts a form action only under the Keycloak login prefix of the environment",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(
        /LOGIN="https:\/\/[^"]+\/realms\/platform\/login-actions\/"/,
      );
      expect(script).toMatch(/"\$LOGIN"\*\)/);
    },
    timeout,
  );

  it(
    "sends the Secret and the User answers to /dev/null",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(/kquiet\(\) \{\s+curl -s -o \/dev\/null /);
      expect(script).toMatch(/kquiet -X POST "\$SECRETS"/);
      expect(script).toMatch(/kquiet -X POST "\$USERS"/);
    },
    timeout,
  );

  it(
    "keeps the tmp volume in memory, and mounts it at /tmp in the sign-in container",
    async () => {
      const pod = jobPod(await renderSignin());
      const tmp = pod.volumes.find(
        (volume: Record<string, any>) => volume.name === "tmp",
      );
      expect(tmp?.emptyDir?.medium).toBe("Memory");
      const signIn = pod.containers.find(
        (container: Record<string, any>) => container.name === "sign-in",
      );
      expect(signIn.volumeMounts).toContainEqual(
        expect.objectContaining({ name: "tmp", mountPath: "/tmp" }),
      );
    },
    timeout,
  );

  it(
    "traps TERM and INT, so the deadline's kill still runs the clean-up",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(/trap 'exit 143' TERM/);
      expect(script).toMatch(/trap 'exit 130' INT/);
      expect(script).toMatch(/trap cleanup EXIT/);
    },
    timeout,
  );

  it(
    "reads the cockpit availability after the first sign-in, and prints only its state and part counts",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(
        /AVAIL="https:\/\/[^"]+\/api\/cockpit\/availability"/,
      );
      expect(script).toMatch(/"\$AVAIL"/);
      expect(script).toMatch(/availableReplicas/);
      expect(script).not.toMatch(/cat \/tmp\/avail/);
      expect(script).not.toMatch(/cat \/tmp\/login/);
    },
    timeout,
  );
});

describe("the sign-in test user proof Job: the HTTP rule", () => {
  it(
    "makes exactly one form POST to the app's login, and no other form POST",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script.match(/application\/x-www-form-urlencoded/g)).toHaveLength(
        1,
      );
    },
    timeout,
  );

  it(
    "sends the write header in exactly one write probe, to the tiles API and to no other path",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script.match(/X-Undercurrent-Write/g)).toHaveLength(1);
      expect(script).toMatch(/"\$\{APP%\/\}\/api\/tiles"/);
    },
    timeout,
  );

  it(
    "reads no token endpoint and makes no password grant",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).not.toMatch(/grant_type=password/);
      expect(script).not.toMatch(/protocol\/openid-connect\/token/);
      expect(script).not.toMatch(/client_id=admin-cli/);
    },
    timeout,
  );

  it(
    "puts the password only into the login form body, read from stdin, never into a URL or an argument",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(
        /printf 'username=%s&password=%s&credentialId=' kore-signin-test-proof "\$PW" \| curl/,
      );
      expect(script).not.toMatch(/https?:\/\/[^\n]*\$PW/);
      expect(script).not.toMatch(/-d "[^"]*\$PW/);
    },
    timeout,
  );
});

describe("the sign-in test user proof Job: what it prints", () => {
  it(
    "prints no password, no token and no shell trace, and decodes no Secret value",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).not.toMatch(/echo[^\n]*\$PW/);
      expect(script).not.toMatch(/echo[^\n]*\$\(cat \$SA\/token\)/);
      expect(script).not.toMatch(/set -x/);
      expect(script).not.toMatch(/base64/);
      expect(script).not.toMatch(/get secret[^\n]*-o\s*(yaml|json)/);
    },
    timeout,
  );
});

describe("the sign-in test user proof Job: its containers", () => {
  it(
    "runs only the sign-in and the write refusal, as the one main container from the curl image, pinned by digest, and no init container",
    async () => {
      const pod = jobPod(await renderSignin());
      expect(pod.initContainers).toBeUndefined();
      expect(pod.containers).toHaveLength(1);
      expect(pod.containers[0].name).toBe("sign-in");
      expect(pod.containers[0].image).toMatch(
        /^docker\.io\/curlimages\/curl@sha256:[0-9a-f]{64}$/,
      );
    },
    timeout,
  );

  it(
    "starts no lane check in the Sync hook: no container runs the lane check script, and no container names the six lanes",
    async () => {
      const rendered = JSON.stringify(jobPod(await renderSignin()));
      expect(rendered).not.toContain("lane-check.mjs");
      expect(rendered).not.toContain("check-lanes");
      expect(rendered).not.toContain("SIGNIN_LANES");
    },
    timeout,
  );

  it(
    "tells the sign-in in the Sync hook not to read the cockpit snapshot, and writes no answer to the work volume for it",
    async () => {
      const pod = jobPod(await renderSignin());
      expect(pod.containers[0].env).toContainEqual({
        name: "CHECK_SNAPSHOT",
        value: "false",
      });
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(
        /if \[ "\$CHECK_SNAPSHOT" = "true" \]; then\n  snap=\$\(curl /,
      );
    },
    timeout,
  );

  it(
    "gives the sign-in container its service account token through a projected volume, and writes the cockpit snapshot to the work volume",
    async () => {
      const rendered = await renderSignin();
      const pod = jobPod(rendered);
      expect(
        pod.volumes.some((volume: Record<string, any>) =>
          (volume.projected?.sources ?? []).some(
            (source: Record<string, any>) =>
              source.serviceAccountToken !== undefined,
          ),
        ),
      ).toBe(true);
      expect(pod.containers[0].volumeMounts).toContainEqual(
        expect.objectContaining({
          mountPath: "/var/run/secrets/kubernetes.io/serviceaccount",
        }),
      );
      const script = checkScriptOf(rendered);
      expect(script).toMatch(/-o \/work\/snapshot\.json/);
      expect(script).not.toMatch(/cat \/work/);
    },
    timeout,
  );
});

describe("the sign-in test user proof Job: the snapshot and the other Users", () => {
  it(
    "reads the snapshot with the session cookie after the first sign-in, and names the fix for any answer other than 200",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(
        /SNAPSHOT="https:\/\/[^"]+\/api\/cockpit\/snapshot"/,
      );
      expect(script).toMatch(
        /-b "\$J1" -o \/work\/snapshot\.json -w '%\{http_code\}' "\$SNAPSHOT"/,
      );
      expect(script).toMatch(
        /cockpit snapshot answered HTTP \$snap\. To fix: /,
      );
    },
    timeout,
  );

  it(
    "tells the operator the fix for a User or Secret that another run still holds",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(
        /another sign-in check still holds the test User or its password Secret; this run stopped and deleted nothing\. To fix: /,
      );
    },
    timeout,
  );
});

describe("the sign-in test user proof Job: the six lanes and the run", () => {
  it(
    "refuses a list of any other length of lanes, in the Sync hook as in the schedule",
    async () => {
      expect(await renderRefusal(["--set", "lanes={a,b,c,d,e}"])).toContain(
        "lanes must name the six lanes",
      );
    },
    timeout,
  );

  it(
    "ships the lane check and its rows module in the same ConfigMap as the sign-in",
    async () => {
      const config = documentOf(
        await renderSignin(),
        "ConfigMap",
        "signin-check-user",
      );
      expect(Object.keys(config.data)).toEqual(
        expect.arrayContaining(["check.sh", "lane-check.mjs", "lane-rows.mjs"]),
      );
    },
    timeout,
  );

  it(
    "runs as its own service account, as an Argo CD hook after the admission guard",
    async () => {
      const rendered = await renderSignin();
      const job = documentOf(rendered, "Job", "signin-check");
      expect(job.spec.template.spec.serviceAccountName).toBe("signin-test-job");
      expect(job.metadata.annotations["argocd.argoproj.io/hook"]).toBe("Sync");
      expect(waveOf(job)).toBeGreaterThan(
        waveOf(
          documentOf(rendered, "KoreSigninUserGuard", "kore-signin-user-guard"),
        ),
      );
    },
    timeout,
  );

  it(
    "refuses to render without the app's public address",
    async () => {
      expect(await renderRefusal(["--set", "appUrl="])).toContain(
        "appUrl must be set to the app's public address",
      );
    },
    timeout,
  );

  it(
    "names the platform realm by realmId, not by a realm reference",
    async () => {
      const script = checkScriptOf(await renderSignin());
      expect(script).toMatch(/"realmId":"platform"/);
      expect(script).not.toMatch(/realmIdRef/);
    },
    timeout,
  );

  it(
    "makes the User without the kore-test-ends-at annotation, since the API server sets creationTimestamp",
    async () => {
      expect(checkScriptOf(await renderSignin())).not.toMatch(
        /kore-test-ends-at/,
      );
    },
    timeout,
  );

  it("the negative checks of the proof script each catch the line they forbid", () => {
    const planted: Array<[string, RegExp]> = [
      ["foo || return 0", /\|\| return 0/],
      ["cat /tmp/avail.json", /cat \/tmp\/avail/],
      ["cat /tmp/login.html", /cat \/tmp\/login/],
      ["grant_type=password", /grant_type=password/],
      ["/protocol/openid-connect/token", /protocol\/openid-connect\/token/],
      ["client_id=admin-cli", /client_id=admin-cli/],
      ["curl https://x/login?p=$PW", /https?:\/\/[^\n]*\$PW/],
      ['curl -d "p=$PW" x', /-d "[^"]*\$PW/],
      ["echo $PW", /echo[^\n]*\$PW/],
      ["echo $(cat $SA/token)", /echo[^\n]*\$\(cat \$SA\/token\)/],
      ["set -x", /set -x/],
      ["echo x | base64 -d", /base64/],
      ["kubectl get secret s -o yaml", /get secret[^\n]*-o\s*(yaml|json)/],
      ["cat /work/snapshot.json", /cat \/work/],
      ["realmIdRef: x", /realmIdRef/],
      ["kore-test-ends-at: x", /kore-test-ends-at/],
    ];
    for (const [line, pattern] of planted) {
      expect(line, `the pattern ${pattern} must catch this line`).toMatch(
        pattern,
      );
    }
  });
});
