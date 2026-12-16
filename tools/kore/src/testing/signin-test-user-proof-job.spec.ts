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

describe("the sign-in test user proof Job", () => {
  it("makes the User only after the password Secret exists", () => {
    const script = read("templates/user-config.yaml");
    const waitsForSecret = script.indexOf("get secret signin-test-password");
    const createsUser = script.indexOf("create -f -");
    expect(waitsForSecret).toBeGreaterThan(-1);
    expect(createsUser).toBeGreaterThan(waitsForSecret);
  });

  it("counts the proof as passed only when a real sign-in returns HTTP 200", () => {
    expect(read("templates/user-config.yaml")).toMatch(
      /\[ "\$code" = "200" \]/,
    );
  });

  it("runs as an Argo CD hook after the password, the realm and the guard", () => {
    const job = waveOfDocument("proof-job.yaml", "Job");
    expect(job).toBeGreaterThan(waveOfDocument("password.yaml", "Password"));
    expect(job).toBeGreaterThan(waveOfDocument("realm.yaml", "Realm"));
    expect(read("templates/proof-job.yaml")).toMatch(
      /"argocd\.argoproj\.io\/hook": "Sync"/,
    );
  });

  it("prints no Secret value: no -o yaml or -o json on a Secret, no base64, no echo of the password, no shell trace", () => {
    const text = [
      read("templates/user-config.yaml"),
      read("templates/proof-job.yaml"),
      read("templates/sweeper.yaml"),
    ].join("\n");
    expect(text).not.toMatch(/get secret[^\n]*-o\s*(yaml|json)/);
    expect(text).not.toMatch(/base64/);
    expect(text).not.toMatch(/echo[^\n]*\$\{?PASSWORD/);
    expect(text).not.toMatch(/set -x/);
  });

  it("pins the Job's image by digest, with no floating tag", () => {
    expect(read("values.yaml")).toMatch(/^image: \S+@sha256:[0-9a-f]{64}$/m);
    expect(read("values.yaml")).not.toMatch(/latest/);
  });
});

describe("the sign-in test user sweeper", () => {
  it("removes a User only when its end time has passed, and keeps the rest", () => {
    const sweeper = read("templates/sweeper.yaml");
    expect(sweeper).toMatch(/"\$older" = "\$ends" \]/);
    expect(sweeper).toMatch(/keeping \$name: end time not yet passed/);
    expect(sweeper).toMatch(/removing \$name: end time passed/);
  });

  it("runs on a schedule with at most one run at a time", () => {
    const sweeper = read("templates/sweeper.yaml");
    expect(sweeper).toMatch(/concurrencyPolicy: Forbid/);
    expect(sweeper).toMatch(/kind: CronJob/);
  });
});
