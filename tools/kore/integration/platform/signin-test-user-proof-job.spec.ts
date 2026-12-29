import { describe, expect, it } from "vitest";
import {
  checkScriptOf,
  documentOf,
  renderSignin,
  timeout,
} from "./signin-test-user-support.js";
import { runCheck } from "./signin-test-user-check-support.js";

interface Pod {
  serviceAccountName?: string;
  initContainers?: unknown;
  containers: {
    name: string;
    image: string;
    env?: unknown[];
    volumeMounts?: unknown[];
  }[];
  volumes: {
    name: string;
    emptyDir?: { medium?: string };
    projected?: { sources?: { serviceAccountToken?: unknown }[] };
  }[];
}

function jobPod(rendered: string): Pod {
  const spec = documentOf(rendered, "Job", "signin-check").spec as {
    template: { spec: Pod };
  };
  return spec.template.spec;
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
});

describe("the sign-in test user proof Job: the password and the sign-in marker", () => {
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
});

describe("the sign-in test user proof Job: the login form and the Secret", () => {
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
      const tmp = pod.volumes.find((volume) => volume.name === "tmp");
      expect(tmp?.emptyDir?.medium).toBe("Memory");
      const signIn = pod.containers.find(
        (container) => container.name === "sign-in",
      );
      expect(signIn?.volumeMounts).toContainEqual(
        expect.objectContaining({ name: "tmp", mountPath: "/tmp" }),
      );
    },
    timeout,
  );
});

describe("the sign-in test user proof Job: the trap and the availability", () => {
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
