import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  documentOf,
  documentsOfKind,
  renderSignin,
  timeout,
} from "./signin-test-user-support.js";

const nonprod = new URL(
  "../../../../infra/environments/nonprod/",
  import.meta.url,
);
const scheduleName = "signin-check-schedule";

interface Container {
  name: string;
  image: string;
  env?: unknown[];
  volumeMounts?: { mountPath?: string; readOnly?: boolean }[];
}

interface PodSpec {
  serviceAccountName?: string;
  automountServiceAccountToken?: boolean;
  restartPolicy?: string;
  securityContext?: unknown;
  volumes?: unknown[];
  containers: Container[];
  initContainers?: Container[];
}

interface CronJobSpec {
  schedule: string;
  concurrencyPolicy: string;
  jobTemplate: {
    spec: { activeDeadlineSeconds?: number; template: { spec: PodSpec } };
  };
}

interface JobSpec {
  activeDeadlineSeconds?: number;
  template: { spec: PodSpec };
}

function cronSpecOf(rendered: string): CronJobSpec {
  return documentOf(rendered, "CronJob", scheduleName).spec as CronJobSpec;
}

function hookSpecOf(rendered: string): JobSpec {
  return documentOf(rendered, "Job", "signin-check").spec as JobSpec;
}

function scheduledPod(rendered: string): PodSpec {
  return cronSpecOf(rendered).jobTemplate.spec.template.spec;
}

describe("the sign-in test user check: its schedule, as rendered", () => {
  it(
    "runs the check from a CronJob on the schedule the values give, every 6 hours by default",
    async () => {
      expect(cronSpecOf(await renderSignin()).schedule).toBe("0 */6 * * *");
    },
    timeout,
  );

  it(
    "renders no CronJob for the check when checkSchedule is empty, so an environment can leave the schedule off",
    async () => {
      const rendered = await renderSignin(["--set-string", "checkSchedule="]);
      const names = documentsOfKind(rendered, "CronJob").map(
        (job) => (job.metadata as { name: string }).name,
      );
      expect(names).not.toContain(scheduleName);
    },
    timeout,
  );

  it(
    "forbids a scheduled run to overlap another, since two runs would make and delete the same User",
    async () => {
      expect(cronSpecOf(await renderSignin()).concurrencyPolicy).toBe("Forbid");
    },
    timeout,
  );
});

describe("the sign-in test user check: the pod of the scheduled run", () => {
  it(
    "gives the scheduled run the same pod settings, volumes and sign-in container as the Argo CD hook Job, and adds only the lane check",
    async () => {
      const rendered = await renderSignin();
      const hookPod = hookSpecOf(rendered).template.spec;
      const schedulePod = scheduledPod(rendered);
      for (const key of [
        "serviceAccountName",
        "automountServiceAccountToken",
        "restartPolicy",
        "securityContext",
        "volumes",
      ] as const) {
        expect(schedulePod[key]).toEqual(hookPod[key]);
      }
      const hookSignIn = hookPod.containers[0];
      const scheduleSignIn = schedulePod.initContainers?.[0];
      expect(scheduleSignIn?.image).toEqual(hookSignIn?.image);
      expect(scheduleSignIn?.volumeMounts).toEqual(hookSignIn?.volumeMounts);
      expect(schedulePod.containers.map((c) => c.name)).toEqual([
        "check-lanes",
      ]);
    },
    timeout,
  );

  it(
    "gives the scheduled run no Argo CD hook, so Argo CD does not track the Jobs that it makes",
    async () => {
      const schedule = documentOf(
        await renderSignin(),
        "CronJob",
        scheduleName,
      );
      const annotations =
        (schedule.metadata as { annotations?: Record<string, string> })
          .annotations ?? {};
      expect(Object.keys(annotations)).toEqual([
        "argocd.argoproj.io/sync-wave",
      ]);
    },
    timeout,
  );
});

describe("the sign-in test user check: the deadline and the service account", () => {
  it(
    "gives the scheduled run the same deadline as the hook Job",
    async () => {
      const rendered = await renderSignin();
      expect(hookSpecOf(rendered).activeDeadlineSeconds).toBe(900);
      expect(cronSpecOf(rendered).jobTemplate.spec.activeDeadlineSeconds).toBe(
        900,
      );
    },
    timeout,
  );

  it(
    "gives the scheduled run and the hook Job the service account signin-test-job",
    async () => {
      const rendered = await renderSignin();
      expect(hookSpecOf(rendered).template.spec.serviceAccountName).toBe(
        "signin-test-job",
      );
      expect(scheduledPod(rendered).serviceAccountName).toBe("signin-test-job");
    },
    timeout,
  );
});

describe("the sign-in test user check: the nonprod environment", () => {
  it("holds the public Undercurrent and Keycloak hosts, the local CA ConfigMap, an empty schedule and no enabled key", () => {
    expect(
      readFileSync(new URL("values/signin-test-user.yaml", nonprod), "utf8"),
    ).toBe(`appUrl: "https://undercurrent.platform.nonprod.corekraft.ca/"
keycloakLoginPrefix: "https://keycloak.platform.nonprod.corekraft.ca/realms/platform/login-actions/"
availabilityUrl: "https://undercurrent.platform.nonprod.corekraft.ca/api/cockpit/availability"
whoamiUrl: "https://undercurrent.platform.nonprod.corekraft.ca/api/whoami"
snapshotUrl: "https://undercurrent.platform.nonprod.corekraft.ca/api/cockpit/snapshot"
checkSchedule: ""
localCa:
  configMap: "kore-local-ca"
`);
  });

  it("maps the sign-in component to its nonprod values file, and sets the sign-in flag false", () => {
    const environment = readFileSync(
      new URL("environment.yaml", nonprod),
      "utf8",
    );
    expect(environment).toMatch(
      /"kore-signin-test-user":\s*\["infra\/environments\/nonprod\/values\/signin-test-user\.yaml"\]/,
    );
    expect(environment).toMatch(/"signin-test-user-proof": false/);
  });
});

describe("the sign-in test user schedule: its pod runs the lane check after the sign-in", () => {
  it(
    "runs the sign-in as the init container from the curl image, then the lane check as the one main container from the Node image, both pinned by digest",
    async () => {
      const pod = scheduledPod(await renderSignin());
      expect(pod.initContainers).toHaveLength(1);
      expect(pod.initContainers?.[0]?.name).toBe("sign-in");
      expect(pod.initContainers?.[0]?.image).toMatch(
        /^docker\.io\/curlimages\/curl@sha256:[0-9a-f]{64}$/,
      );
      expect(pod.containers).toHaveLength(1);
      expect(pod.containers[0]?.name).toBe("check-lanes");
      expect(pod.containers[0]?.image).toMatch(
        /^gcr\.io\/distroless\/nodejs26-debian13:nonroot@sha256:[0-9a-f]{64}$/,
      );
    },
    timeout,
  );

  it(
    "tells the sign-in in the scheduled job to read the cockpit snapshot, so the lane check has its answer",
    async () => {
      const pod = scheduledPod(await renderSignin());
      expect(pod.initContainers?.[0]?.env).toContainEqual({
        name: "CHECK_SNAPSHOT",
        value: "true",
      });
    },
    timeout,
  );

  it(
    "names the six lanes to the lane check, gives it no service account token, and mounts the work volume read-only",
    async () => {
      const pod = scheduledPod(await renderSignin());
      expect(pod.automountServiceAccountToken).toBe(false);
      const lanes = pod.containers[0];
      expect(lanes?.env).toContainEqual({
        name: "SIGNIN_LANES",
        value: "agent-runtime,identity,lanes,prod-path,secrets,undercurrent",
      });
      expect(lanes?.volumeMounts).toContainEqual(
        expect.objectContaining({ mountPath: "/work", readOnly: true }),
      );
      expect(
        lanes?.volumeMounts?.some((mount) =>
          String(mount.mountPath).includes("serviceaccount"),
        ),
      ).toBe(false);
    },
    timeout,
  );
});
