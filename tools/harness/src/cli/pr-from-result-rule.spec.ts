import { describe, expect, it } from "vitest";
import {
  allows,
  checkedBy,
  listedBy,
  nameable,
  permits,
  refusedEntry,
} from "./pr-from-result-rule.js";

const secretShaped = (): string => ["ghp", "_", "a".repeat(36)].join("");

const assertPermitted = (path: string): void => {
  expect(permits([path], path), path).toBe(true);
};

const assertRefused = (path: string): void => {
  expect(permits([path], path), path).toBe(false);
};

describe("the section Files of a ticket", () => {
  it("lists each dash line of the section Files in backticks and stops at the next heading", () => {
    const body =
      "Text.\n\n## Files\n\n- `apps/agent-runtime/`\n- `docs/note.md`\n\n## Notes\n\n- `tools/harness/`\n";

    expect(listedBy(body)).toEqual(["apps/agent-runtime/", "docs/note.md"]);
  });

  it("lists no path when the ticket has no section Files", () => {
    expect(listedBy("## Notes\n\n- `docs/note.md`\n")).toEqual([]);
  });
});

describe("which changed paths a named entry allows", () => {
  it("allows a named file and each file below a named folder, and no other path", () => {
    const named = ["docs/note.md", "apps/agent-runtime/"];

    expect(allows(named, "docs/note.md")).toBe(true);
    expect(allows(named, "apps/agent-runtime/src/Main.kt")).toBe(true);
    expect(allows(named, "docs/other.md")).toBe(false);
    expect(allows(named, "apps/agent-runtime-old/Main.kt")).toBe(false);
    expect(allows([], "docs/note.md")).toBe(false);
  });

  it("permits no path that the section Files does not name", () => {
    expect(permits(["docs/note.md"], "docs/other.md")).toBe(false);
    expect(permits(["apps/web/src/"], "apps/other/src/Main.kt")).toBe(false);
  });

  it("refuses a path in a new top folder that the section names, without a change to the list", () => {
    expect(permits(["newtop/src/Main.kt"], "newtop/src/Main.kt")).toBe(false);
    expect(permits(["newtop/"], "newtop/src/Main.kt")).toBe(false);
  });
});

describe("the fixed refusals of a named entry", () => {
  it("refuses a named workflow, guard, agent file or agent configuration, and names the entry", () => {
    [
      ".github/workflows/ci.yml",
      ".github/",
      ".claude/settings.json",
      "tools/harness/",
      "tools/kore/.husky/pre-commit",
      "AGENTS.md",
      "apps/agent-runtime/CLAUDE.md",
      ".envrc",
    ].forEach((entry) => {
      expect(refusedEntry(["docs/note.md", entry]), entry).toBe(entry);
    });
  });

  it("refuses a named folder that holds a guard, and the parent of one", () => {
    expect(refusedEntry(["tools/"])).toBe("tools/");
    expect(refusedEntry(["infra/"])).toBe("infra/");
  });
});

describe("the fixed refusals of a named key, prod and record file", () => {
  it("refuses a named key file, key folder, RBAC template and policy folder", () => {
    [
      "apps/agent-runtime/deploy/signing.key",
      "apps/agent-runtime/deploy/tls.pem",
      "apps/agent-runtime/deploy/id_ed25519",
      "apps/agent-runtime/keys/",
      "infra/charts/platform/templates/agent-rbac.yaml",
      "infra/policies/gatekeeper/constraints/one.yaml",
    ].forEach((entry) => {
      expect(refusedEntry([entry]), entry).toBe(entry);
    });
  });

  it("refuses a named file of prod", () => {
    [
      "apps/agent-runtime/values-prod.yaml",
      "apps/agent-runtime/prod/values.yaml",
      "apps/agent-runtime/prod.env",
    ].forEach((entry) => {
      expect(refusedEntry([entry]), entry).toBe(entry);
    });
  });

  it("refuses an absolute path, a path with two dots and a path into git", () => {
    [
      "/etc/passwd",
      "docs/../AGENTS.md",
      "apps/../apps/x.kt",
      "apps/.git/config",
      "apps//x.kt",
      "apps/a\\b.kt",
    ].forEach((entry) => {
      expect(refusedEntry([entry]), entry).toBe(entry);
    });
  });

  it("refuses a named decision record or idea record, in the docs folder or in a domain", () => {
    [
      "docs/domains/agent-runtime/decisions/",
      "docs/domains/agent-runtime/decisions/0425-a-record.md",
      "docs/decisions/0001-a-record.md",
      "docs/ideas/0273-an-idea.md",
    ].forEach((entry) => {
      expect(refusedEntry([entry]), entry).toBe(entry);
    });
  });

  it("leaves docs and the agent runtime app unrefused", () => {
    [
      "docs/note.md",
      "apps/agent-runtime/image/relay.py",
      "docs/domains/agent-runtime/CHARTER.md",
    ].forEach((entry) => {
      expect(refusedEntry([entry]), entry).toBeUndefined();
    });
  });

  it("refuses at the start a named file that no allowed form permits, such as apps agent-runtime flags yaml", () => {
    expect(() =>
      checkedBy("## Files\n\n- `apps/agent-runtime/flags.yaml`\n"),
    ).toThrow(/apps\/agent-runtime\/flags\.yaml/u);
  });

  it("accepts at the start a named folder at or below an allowed root", () => {
    expect(checkedBy("## Files\n\n- `apps/web/src/`\n- `docs/`\n")).toEqual([
      "apps/web/src/",
      "docs/",
    ]);
  });

  it("refuses at the start a named folder above an allowed root", () => {
    expect(() => checkedBy("## Files\n\n- `apps/web/`\n")).toThrow(
      /apps\/web\//u,
    );
  });
});

describe("the allowed forms of a changed path", () => {
  it("permits a change of the source of an app, of its bff and of its frontend", () => {
    [
      "apps/web/src/Main.kt",
      "apps/web/bff/src/Route.kt",
      "apps/web/frontend/src/App.tsx",
    ].forEach(assertPermitted);
  });

  it("permits a change of the source and of the integration tests of the tool kore", () => {
    [
      "tools/kore/src/Main.ts",
      "tools/kore/integration/config/one.spec.ts",
    ].forEach(assertPermitted);
  });

  it("permits a Markdown file below docs that is no decision, idea or agent file, and no other docs file", () => {
    ["docs/note.md", "docs/domains/agent-runtime/CHARTER.md"].forEach(
      assertPermitted,
    );
    assertRefused("docs/note.txt");
  });

  it("permits the two relay files of the sandbox image by name, and no other file of the image", () => {
    [
      "apps/agent-runtime/image/relay.py",
      "apps/agent-runtime/image/test_relay.py",
    ].forEach(assertPermitted);
    assertRefused("apps/agent-runtime/image/work.py");
  });

  it("refuses a change under apps grants, whole, whatever the case", () => {
    [
      "apps/grants/src/Main.kt",
      "apps/grants/bff/src/Route.kt",
      "Apps/Grants/src/Main.kt",
    ].forEach(assertRefused);
  });

  it("refuses a change under apps credential-provider, whole", () => {
    assertRefused("apps/credential-provider/src/main/Main.kt");
  });

  it("refuses a change in a resources folder", () => {
    [
      "apps/web/src/main/resources/app.yml",
      "apps/web/src/resources/x.kt",
    ].forEach(assertRefused);
  });

  it("refuses a change in a migrations folder and in a folder named migration", () => {
    ["apps/web/src/migrations/V1.sql", "apps/web/src/migration/V2.sql"].forEach(
      assertRefused,
    );
  });

  it("refuses a change under tools kore src security", () => {
    assertRefused("tools/kore/src/security/Policy.ts");
  });

  it("refuses a change under tools kore src ticket-result", () => {
    assertRefused("tools/kore/src/ticket-result/Check.ts");
  });

  it("refuses a change under tools kore integration contracts", () => {
    assertRefused("tools/kore/integration/contracts/one.spec.ts");
  });

  it("refuses a change anywhere under apps agent-runtime src, main and test", () => {
    [
      "apps/agent-runtime/src/main/kotlin/dev/kore/agentruntime/api/Controller.kt",
      "apps/agent-runtime/src/test/kotlin/dev/kore/agentruntime/api/ControllerTest.kt",
    ].forEach(assertRefused);
    assertPermitted("apps/agent-runtime/image/relay.py");
  });
});

describe("the fixed words of a path segment", () => {
  it.each([
    "guard",
    "policy",
    "policies",
    "admission",
    "authoriz",
    "authz",
    "rbac",
    "permission",
    "credential",
    "secret",
    "grants",
    "security",
    "signin",
    "sign-in",
    "login",
    "token",
    "keycloak",
    "session",
    "password",
  ])("refuses a path segment that contains the word %s", (word) => {
    assertRefused(`apps/web/src/my-${word}.kt`);
  });

  it.each(["auth", "access", "identity", "gate", "gates"])(
    "refuses a path segment that equals the word %s, and a file name equal to it without its extension",
    (word) => {
      assertRefused(`apps/web/src/${word}/Main.kt`);
      assertRefused(`apps/web/src/${word}.ts`);
    },
  );

  it("refuses a path segment that begins with gate-", () => {
    assertRefused("apps/web/src/gate-one.kt");
  });

  it("refuses a path segment that has -gate in it", () => {
    assertRefused("apps/web/src/one-gate.kt");
  });

  it("refuses the file auth spec ts, whose name without its extension is auth", () => {
    assertRefused("apps/web/src/auth.spec.ts");
  });

  it("refuses the file gate live spec ts, whose name without its extension is gate", () => {
    assertRefused("apps/web/src/gate.live.spec.ts");
  });

  it("refuses the file AuthFilter kt, because its segment contains auth", () => {
    assertRefused("apps/web/src/AuthFilter.kt");
  });

  it("refuses the file oauth ts, because its segment contains auth", () => {
    assertRefused("apps/web/src/oauth.ts");
  });

  it("permits the file author-list ts, because each auth in it reads author", () => {
    assertPermitted("apps/web/src/author-list.ts");
  });

  it("refuses a named key file, found by its suffix in any case", () => {
    assertRefused("apps/web/src/Signing.KEY");
  });
});

describe("the names that a refusal may print", () => {
  it("names a changed path in the answer only when it is printable ASCII", () => {
    expect(nameable("apps/web/src/Main.kt")).toBe(true);
    expect(nameable("apps/web/src/Main\u00e9.kt")).toBe(false);
    expect(nameable("apps/web/src/Main\u0007.kt")).toBe(false);
  });

  it("names a changed path in the answer only when it has at most 200 characters", () => {
    const path = `apps/web/src/${"a".repeat(184)}.kt`;
    expect(path.length).toBe(200);
    expect(nameable(path)).toBe(true);
    expect(nameable(`${path}a`)).toBe(false);
  });

  it("names a changed path in the answer only when no secret form is found in the path", () => {
    expect(nameable(`apps/web/src/${secretShaped()}.kt`)).toBe(false);
  });

  it("names a changed path in the answer only when no decoded reading of the path holds a secret form", () => {
    const encoded = Buffer.from(secretShaped()).toString("base64");
    expect(nameable(`apps/web/src/${encoded}.kt`)).toBe(false);
  });
});
