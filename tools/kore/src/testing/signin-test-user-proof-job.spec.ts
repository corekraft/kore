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

  it("runs as an Argo CD hook after the admission guard is in place", () => {
    const job = waveOfDocument("proof-job.yaml", "Job");
    expect(job).toBeGreaterThan(
      waveOfDocument("guard.yaml", "KoreSigninUserGuard"),
    );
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

  it("removes an expired password Secret with its User, and reads no Secret value", () => {
    const sweeper = read("templates/sweeper.yaml");
    expect(sweeper).toMatch(/delete secret signin-test-password/);
    expect(sweeper).not.toMatch(/externalsecrets|generators\.external-secrets/);
    expect(sweeper).not.toMatch(/get secret/);
    expect(sweeper).toMatch(/serviceAccountName: signin-test-sweeper/);
  });
});

describe("the proof Job's HTTP rule", () => {
  const jobText = () =>
    [
      read("templates/user-config.yaml"),
      read("templates/proof-job.yaml"),
      read("templates/sweeper.yaml"),
    ].join("\n");

  it("sends no write header to any app, so no X-Undercurrent-Write header appears in the Job", () => {
    expect(jobText()).not.toMatch(/X-Undercurrent-Write/i);
  });

  it("makes no request but the sign-in: its only non-GET call is the password grant to Keycloak's token endpoint", () => {
    const text = jobText();
    const posts = text.match(/--post-data=/g) ?? [];
    expect(posts).toHaveLength(1);
    expect(text).toMatch(
      /--post-data="grant_type=password[^"]*"[\s\S]*?protocol\/openid-connect\/token/,
    );
    expect(text).not.toMatch(/--method=|-X (POST|PUT|PATCH|DELETE)/);
  });
});

describe("the per-run password Secret", () => {
  it("is made by the init container from the system random source, in one create, and no External Secrets object is used", () => {
    const job = read("templates/proof-job.yaml");
    expect(job).toMatch(/^\s+initContainers:/m);
    const prepare = read("templates/user-config.yaml");
    expect(prepare).toMatch(/head -c 4096 \/dev\/urandom/);
    expect(prepare).toMatch(/-lt 32/);
    expect(prepare).toMatch(/create -f -/);
    expect(prepare).not.toMatch(
      /ExternalSecret|externalsecrets|generators\.external-secrets/,
    );
  });

  it("is deleted with its User in the proof's clean-up step, also after a failure", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/trap cleanup EXIT/);
    expect(script).toMatch(/trap cleanup_failed EXIT/);
    expect(script).toMatch(
      /delete secret signin-test-password --ignore-not-found/,
    );
    expect(script).toMatch(
      /delete users\.user\.keycloak\.m\.crossplane\.io signin-check-proof/,
    );
  });

  it("names the platform realm by realmId, not by a realm reference", () => {
    const script = read("templates/user-config.yaml");
    expect(script).toMatch(/realmId: \{\{ \.Values\.realm \}\}/);
    expect(script).not.toMatch(/realmIdRef/);
  });

  it("runs the proof Job as its own service account only", () => {
    expect(read("templates/proof-job.yaml")).toMatch(
      /serviceAccountName: signin-test-job/,
    );
  });
});
