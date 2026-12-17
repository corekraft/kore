import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const chart = new URL(
  "../../../../infra/charts/signin-test-user/",
  import.meta.url,
);

function read(path: string): string {
  return readFileSync(new URL(path, chart), "utf8");
}

function templates(): { name: string; text: string }[] {
  return readdirSync(new URL("templates/", chart))
    .filter((name) => name.endsWith(".yaml"))
    .map((name) => ({ name, text: read(`templates/${name}`) }));
}

function allText(): string {
  return [read("values.yaml"), ...templates().map((file) => file.text)].join(
    "\n",
  );
}

function syncWave(name: string): number {
  return Number(/sync-wave": "(\d+)"/.exec(read(`templates/${name}`))?.[1]);
}

function waveOfDocument(name: string, kind: string): number {
  const document = read(`templates/${name}`)
    .split(/^---$/m)
    .find((part) => new RegExp(`^kind: ${kind}$`, "m").test(part));
  return Number(/sync-wave": "(\d+)"/.exec(document ?? "")?.[1]);
}

describe("the signin-test-user chart", () => {
  it("renders nothing unless the enabled value is set, so the flag stays off everywhere", () => {
    expect(read("values.yaml")).toMatch(/^enabled: false$/m);
    for (const file of templates()) {
      expect(file.text.startsWith("{{- if .Values.enabled }}"), file.name).toBe(
        true,
      );
      expect(file.text.trimEnd().endsWith("{{- end }}"), file.name).toBe(true);
    }
  });

  it("never prints a Secret with -o yaml or -o json", () => {
    expect(allText()).not.toMatch(/get secret[^\n]*-o\s*(yaml|json)/);
  });

  it("never echoes the password, enables no shell trace, and decodes no Secret value", () => {
    const text = allText();
    expect(text).not.toMatch(/echo[^\n]*\$\{?PASSWORD/);
    expect(text).not.toMatch(/set -x/);
    expect(text).not.toMatch(/base64/);
  });

  it("creates no realm and no password in the chart: the realm is platform, and the proof Job makes its password per run", () => {
    expect(() => read("templates/realm.yaml")).toThrow();
    expect(() => read("templates/password.yaml")).toThrow();
    const text = allText();
    expect(text).not.toMatch(/^kind: Realm$/m);
    expect(text).not.toMatch(/^kind: Password$/m);
    expect(text).not.toMatch(/^kind: ExternalSecret$/m);
  });

  it("names the platform realm, the only realm the guard allows", () => {
    expect(read("values.yaml")).toMatch(/^realm: platform$/m);
  });

  it("gives the Job's service account no right on groups, roles or memberships", () => {
    expect(read("templates/rbac.yaml")).not.toMatch(
      /group\.keycloak|roles?\.keycloak|memberships|resources: \[[^\]]*(groups|roles|memberships)/,
    );
  });
});

describe("the signin-test-user chart: rights and ordering", () => {
  it("gives the Job no right on External Secrets: the Job makes its own password", () => {
    expect(read("templates/rbac.yaml")).not.toMatch(/external-secrets\.io/);
  });

  it("lets the Job create its one password Secret, and get and delete it only by its name", () => {
    const rbac = read("templates/rbac.yaml");
    expect(rbac).toMatch(/resources: \["secrets"\]\n\s+verbs: \["create"\]/);
    expect(rbac).toMatch(
      /resourceNames: \["signin-test-password"\]\n\s+verbs: \["get", "delete"\]/,
    );
  });

  it("gives the sweeper its own service account, which can list and delete Users and delete the password Secret, but not read it", () => {
    const rbac = read("templates/rbac.yaml");
    expect(rbac).toMatch(/name: signin-test-sweeper\n/);
    expect(rbac).toMatch(
      /resources: \["users"\]\n\s+verbs: \["list", "watch", "delete"\]/,
    );
    expect(rbac).toMatch(
      /resourceNames: \["signin-test-password"\]\n\s+verbs: \["delete"\]/,
    );
  });

  it("applies the Gatekeeper constraint only after the template that defines its kind", () => {
    const template = waveOfDocument("guard.yaml", "ConstraintTemplate");
    const constraint = waveOfDocument("guard.yaml", "KoreSigninUserGuard");
    expect(template).toBeGreaterThan(-1);
    expect(constraint).toBeGreaterThan(template);
  });

  it("creates its own namespace before anything that lives in it", () => {
    expect(syncWave("namespace.yaml")).toBe(0);
    expect(read("templates/namespace.yaml")).toMatch(/^kind: Namespace$/m);
  });

  it("keeps the User out of Argo CD's own resources, because the Job creates it", () => {
    for (const file of templates()) {
      expect(file.text, file.name).not.toMatch(/^kind: User$/m);
    }
  });

  it("ships the policy that its Rego tests check, so the guard cannot drift from them", () => {
    expect(read("templates/guard.yaml")).toMatch(
      /\{\{- \.Files\.Get "files\/guard\.rego" \| nindent 8 \}\}/,
    );
    expect(read("files/guard.rego")).toMatch(/^package koresigninuserguard$/m);
    expect(read("files/guard_test.rego")).toMatch(/^test_refuses_/m);
  });
});
