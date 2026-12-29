import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  checkScriptOf,
  type Doc,
  documentOf,
  documentsOf,
  documentsOfKind,
  renderSignin,
  timeout,
  waveOf,
} from "./signin-test-user-support.js";

const chart = new URL(
  "../../../../infra/charts/signin-test-user/",
  import.meta.url,
);

interface Rule {
  resources?: string[];
  verbs?: string[];
  resourceNames?: string[];
}

function rulesOf(rendered: string, kind: string, name: string): Rule[] {
  return (documentOf(rendered, kind, name).rules as Rule[] | undefined) ?? [];
}

describe("the sign-in test user chart, as rendered", () => {
  it(
    "renders nothing when the enabled value is false",
    async () => {
      expect(
        documentsOf(await renderSignin(["--set", "enabled=false"])),
      ).toEqual([]);
    },
    timeout,
  );

  it(
    "renders no command that prints a Secret with -o yaml or -o json",
    async () => {
      const rendered = await renderSignin();
      expect(rendered).not.toMatch(/get secret[^\n]*-o\s*(yaml|json)/);
    },
    timeout,
  );

  it(
    "prints no password, traces no shell, and decodes no Secret value",
    async () => {
      const rendered = await renderSignin();
      expect(rendered).not.toMatch(/echo[^\n]*\$\{?PW\b/);
      expect(rendered).not.toMatch(/set -x/);
      expect(rendered).not.toMatch(/base64/);
    },
    timeout,
  );
});

describe("the sign-in test user chart: the text checks that guard the rendered text", () => {
  it(
    "the text checks catch a planted Secret read with -o yaml, a shell trace and a base64 decode",
    async () => {
      const rendered = await renderSignin();
      expect(`${rendered}\nkubectl get secret signin-test -o yaml\n`).toMatch(
        /get secret[^\n]*-o\s*(yaml|json)/,
      );
      expect(`${rendered}\nset -x\n`).toMatch(/set -x/);
      expect(`${rendered}\necho x | base64 -d\n`).toMatch(/base64/);
    },
    timeout,
  );

  it(
    "the password check catches a rendered line that echoes the password variable PW",
    async () => {
      const rendered = await renderSignin();
      const leaked = `${rendered}\n        echo "$PW"\n`;
      expect(leaked).toMatch(/echo[^\n]*\$\{?PW\b/);
    },
    timeout,
  );

  it(
    "renders no realm, no password and no ExternalSecret: the realm is platform, and the proof Job makes its password per run",
    async () => {
      const kinds = documentsOf(await renderSignin()).map(
        (document) => document.kind,
      );
      expect(kinds).toContain("Job");
      expect(kinds).not.toContain("Realm");
      expect(kinds).not.toContain("Password");
      expect(kinds).not.toContain("ExternalSecret");
    },
    timeout,
  );

  it(
    "puts the platform realm into the User that the check makes",
    async () => {
      expect(checkScriptOf(await renderSignin())).toMatch(
        /"realmId":"platform"/,
      );
    },
    timeout,
  );

  it(
    "gives the Job's service account rules that name no group, role or membership",
    async () => {
      const rules = JSON.stringify(
        rulesOf(await renderSignin(), "Role", "signin-test-job"),
      );
      expect(rules).toContain("users");
      expect(rules).not.toContain("group.keycloak");
      expect(rules).not.toContain("roles.keycloak");
      expect(rules).not.toContain("memberships");
    },
    timeout,
  );
});

describe("the sign-in test user chart: the rights of the Job and the sweeper", () => {
  it(
    "gives the Job no right on External Secrets: the Job makes its own password",
    async () => {
      const rules = JSON.stringify(
        rulesOf(await renderSignin(), "Role", "signin-test-job"),
      );
      expect(rules).toContain("users");
      expect(rules).not.toContain("external-secrets.io");
    },
    timeout,
  );

  it(
    "lets the Job create its one password Secret, and get and delete it only by its name",
    async () => {
      const rules = rulesOf(await renderSignin(), "Role", "signin-test-job");
      expect(rules).toContainEqual(
        expect.objectContaining({ resources: ["secrets"], verbs: ["create"] }),
      );
      expect(rules).toContainEqual(
        expect.objectContaining({
          resources: ["secrets"],
          resourceNames: ["signin-test-password"],
          verbs: ["get", "delete"],
        }),
      );
    },
    timeout,
  );

  it(
    "gives the sweeper a role that lists, watches and deletes Users and deletes the password Secret by name, and reads no Secret",
    async () => {
      const rules = rulesOf(
        await renderSignin(),
        "Role",
        "signin-test-sweeper",
      );
      expect(rules).toContainEqual(
        expect.objectContaining({
          resources: ["users"],
          verbs: ["list", "watch", "delete"],
        }),
      );
      expect(rules).toContainEqual(
        expect.objectContaining({
          resources: ["secrets"],
          resourceNames: ["signin-test-password"],
          verbs: ["delete"],
        }),
      );
      const secretRules = rules.filter((rule) =>
        (rule.resources ?? []).includes("secrets"),
      );
      for (const rule of secretRules) {
        expect(
          (rule.verbs as string[]).some((verb) =>
            ["get", "list", "watch"].includes(verb),
          ),
        ).toBe(false);
      }
    },
    timeout,
  );
});

describe("the sign-in test user chart: the guard, the namespace and the policy", () => {
  it(
    "applies the Gatekeeper constraint only after the template that defines its kind",
    async () => {
      const rendered = await renderSignin();
      const template = waveOf(
        documentOf(rendered, "ConstraintTemplate", "koresigninuserguard"),
      );
      const constraint = waveOf(
        documentOf(rendered, "KoreSigninUserGuard", "kore-signin-user-guard"),
      );
      expect(template).toBeGreaterThan(-1);
      expect(constraint).toBeGreaterThan(template);
    },
    timeout,
  );

  it(
    "creates its own namespace at sync wave 0, before anything that lives in it",
    async () => {
      const rendered = await renderSignin();
      const namespace = documentOfKindOnly(rendered, "Namespace");
      expect(waveOf(namespace)).toBe(0);
    },
    timeout,
  );

  it(
    "renders no User, because the Job creates it",
    async () => {
      expect(documentsOfKind(await renderSignin(), "User")).toEqual([]);
    },
    timeout,
  );

  it(
    "ships the policy that its Rego tests check, so the guard cannot drift from them",
    async () => {
      const rendered = await renderSignin();
      const template = documentOf(
        rendered,
        "ConstraintTemplate",
        "koresigninuserguard",
      );
      const { targets } = template.spec as { targets: { rego: string }[] };
      expect(targets[0]?.rego).toMatch(/^package koresigninuserguard$/m);
      expect(
        readFileSync(new URL("files/guard_test.rego", chart), "utf8"),
      ).toMatch(/^test_refuses_/m);
    },
    timeout,
  );
});

function documentOfKindOnly(rendered: string, kind: string): Doc {
  const found = documentsOfKind(rendered, kind);
  const [only] = found;
  if (found.length !== 1 || only === undefined) {
    throw new Error(
      `expected one ${kind} in the rendered chart, found ${found.length}`,
    );
  }
  return only;
}
