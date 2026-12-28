import { describe, expect, it } from "vitest";
import {
  documentOf,
  renderSignin,
  timeout,
  documentsOfKind,
} from "./signin-test-user-support.js";

interface SweeperSpec {
  concurrencyPolicy?: string;
  jobTemplate: {
    spec: {
      template: {
        spec: {
          serviceAccountName?: string;
          containers: { image: string }[];
        };
      };
    };
  };
}

function sweeperSpec(rendered: string): SweeperSpec {
  return documentOf(rendered, "CronJob", "signin-sweep").spec as SweeperSpec;
}

describe("the sign-in test user sweeper: who it is, as rendered", () => {
  it(
    "runs as its own service account, not the proof Job's",
    async () => {
      const pod = sweeperSpec(await renderSignin()).jobTemplate.spec.template
        .spec;
      expect(pod.serviceAccountName).toBe("signin-test-sweeper");
    },
    timeout,
  );

  it(
    "runs an approved kubectl image pinned by digest",
    async () => {
      const pod = sweeperSpec(await renderSignin()).jobTemplate.spec.template
        .spec;
      expect(pod.containers[0]?.image).toMatch(
        /^cgr\.dev\/chainguard\/kubectl@sha256:[0-9a-f]{64}$/,
      );
    },
    timeout,
  );

  it(
    "runs on a schedule as a CronJob, with at most one run at a time",
    async () => {
      const rendered = await renderSignin();
      expect(
        documentsOfKind(rendered, "CronJob").map(
          (job) => (job.metadata as { name: string }).name,
        ),
      ).toContain("signin-sweep");
      expect(sweeperSpec(rendered).concurrencyPolicy).toBe("Forbid");
    },
    timeout,
  );

  it(
    "renders a command that reads no Secret: it lists Users and deletes the one Secret by name",
    async () => {
      const text = JSON.stringify(sweeperSpec(await renderSignin()));
      expect(text).not.toMatch(/get secret/);
      expect(text).not.toMatch(/get\s+secrets?\b/);
      expect(text).not.toMatch(/-o\s*(yaml|json)\b/);
    },
    timeout,
  );

  it("the Secret checks of the sweeper command each catch the line they forbid", () => {
    expect("kubectl get secret signin-test-password").toMatch(/get secret/);
    expect("kubectl get secrets -n kore").toMatch(/get\s+secrets?\b/);
    expect("kubectl get users -o yaml").toMatch(/-o\s*(yaml|json)\b/);
  });
});
