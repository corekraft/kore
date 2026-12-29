import { describe, expect, it } from "vitest";
import {
  checkScriptOf,
  documentOf,
  renderRefusal,
  renderSignin,
  timeout,
  waveOf,
} from "./signin-test-user-support.js";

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
      expect(pod.containers[0]?.name).toBe("sign-in");
      expect(pod.containers[0]?.image).toMatch(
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
      expect(pod.containers[0]?.env).toContainEqual({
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
        pod.volumes.some((volume) =>
          (volume.projected?.sources ?? []).some(
            (source) => source.serviceAccountToken !== undefined,
          ),
        ),
      ).toBe(true);
      expect(pod.containers[0]?.volumeMounts).toContainEqual(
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
      expect(Object.keys(config.data as Record<string, unknown>)).toEqual(
        expect.arrayContaining(["check.sh", "lane-check.mjs", "lane-rows.mjs"]),
      );
    },
    timeout,
  );
});

describe("the sign-in test user proof Job: its identity and its names", () => {
  it(
    "runs as its own service account, as an Argo CD hook after the admission guard",
    async () => {
      const rendered = await renderSignin();
      const job = documentOf(rendered, "Job", "signin-check");
      expect(jobPod(rendered).serviceAccountName).toBe("signin-test-job");
      const annotations = (
        job.metadata as { annotations: Record<string, string> }
      ).annotations;
      expect(annotations["argocd.argoproj.io/hook"]).toBe("Sync");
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
});

describe("the sign-in test user proof Job: the negative checks", () => {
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
