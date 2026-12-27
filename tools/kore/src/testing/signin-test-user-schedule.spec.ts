import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const chart = new URL(
  "../../../../infra/charts/signin-test-user/",
  import.meta.url,
);
const nonprod = new URL(
  "../../../../infra/environments/nonprod/",
  import.meta.url,
);

function read(path: string): string {
  return readFileSync(new URL(path, chart), "utf8");
}

describe("the sign-in test user check: its schedule", () => {
  it("runs the check from a CronJob on a schedule that is a value, every 6 hours by default", () => {
    expect(read("values.yaml")).toMatch(/^checkSchedule: "0 \*\/6 \* \* \*"$/m);
    expect(read("templates/check-schedule.yaml")).toMatch(/kind: CronJob/);
    expect(read("templates/check-schedule.yaml")).toMatch(
      /schedule: \{\{ \.Values\.checkSchedule \| quote \}\}/,
    );
  });

  it("renders no CronJob when checkSchedule is empty, so an environment can leave the schedule off", () => {
    expect(read("templates/check-schedule.yaml")).toMatch(
      /^\{\{- if \.Values\.enabled \}\}\n\{\{- if \.Values\.checkSchedule \}\}$/m,
    );
    expect(read("templates/check-schedule.yaml")).toMatch(
      /^\{\{- end \}\}\n\{\{- end \}\}$/m,
    );
  });

  it("forbids a scheduled run to overlap another, since two runs would make and delete the same User", () => {
    expect(read("templates/check-schedule.yaml")).toMatch(
      /concurrencyPolicy: Forbid/,
    );
  });

  it("gives the scheduled run the same pod as the Argo CD hook Job, from one named template", () => {
    expect(read("templates/_signin-check-pod.tpl")).toMatch(
      /define "signin-check\.pod"/,
    );
    expect(read("templates/proof-job.yaml")).toMatch(
      /include "signin-check\.pod" \./,
    );
    expect(read("templates/check-schedule.yaml")).toMatch(
      /include "signin-check\.pod" \./,
    );
  });

  it("gives the scheduled run no Argo CD hook, so Argo CD does not track the Jobs that it makes", () => {
    expect(read("templates/check-schedule.yaml")).not.toMatch(
      /argocd\.argoproj\.io\/hook/,
    );
  });

  it("gives the scheduled run the same deadline and the same service account as the hook Job", () => {
    const schedule = read("templates/check-schedule.yaml");
    expect(schedule).toMatch(/activeDeadlineSeconds: 900/);
    expect(read("templates/_signin-check-pod.tpl")).toMatch(
      /serviceAccountName: signin-test-job/,
    );
  });
});

describe("the sign-in test user check: kore-nonprod", () => {
  it("names the public Undercurrent and Keycloak hosts of kore-nonprod and the local CA ConfigMap, leaves the schedule empty, and sets no enabled key", () => {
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

  it("wires the nonprod values into the sign-in component, and keeps the sign-in flag off", () => {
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
