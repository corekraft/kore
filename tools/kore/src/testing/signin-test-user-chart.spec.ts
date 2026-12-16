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

  it("creates the password before the realm that depends on it, both before the proof Job", () => {
    expect(syncWave("password.yaml")).toBeLessThan(syncWave("realm.yaml"));
    expect(syncWave("realm.yaml")).toBeLessThan(3);
  });

  it("keeps the User out of Argo CD's own resources, because the Job creates it", () => {
    for (const file of templates()) {
      expect(file.text, file.name).not.toMatch(/^kind: User$/m);
    }
  });

  it("refuses a User that names no realm, or that sets a realm id instead of a realm reference", () => {
    const guard = read("templates/guard.yaml");
    expect(guard).toMatch(
      /not input\.review\.object\.spec\.forProvider\.realmIdRef\.name/,
    );
    expect(guard).toMatch(
      /input\.review\.object\.spec\.forProvider\.realmId\b/,
    );
  });

  it("refuses a Memberships that names no group, so an admin group cannot hide behind a missing reference", () => {
    const guard = read("templates/guard.yaml");
    expect(guard).toMatch(
      /not input\.review\.object\.spec\.forProvider\.groupIdRef\.name/,
    );
  });
});
