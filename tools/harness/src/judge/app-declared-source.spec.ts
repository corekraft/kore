import { describe, expect, it } from "vitest";
import {
  codeOf,
  envFormOf,
  gatesOnLine,
  isAppSource,
  isCovered,
  mentions,
  setsTrue,
  settingsOf,
  unclosedCommentAt,
} from "./app-declared-source.js";
import { file } from "./tooling.fixtures.js";

const GATE =
  '@ConditionalOnProperty(name = ["grants.a"], havingValue = "true")';

describe("codeOf removes comments and import lines and keeps the line count", () => {
  it("blanks a line comment, a block comment and an import line, and keeps each line's place", () => {
    const text = [
      "import dev.kore.Gate",
      '// @ConditionalOnProperty(name = ["grants.a"])',
      "class Kept /* gone */ {",
      "/* spans",
      "two lines */",
      "}",
    ].join("\n");
    expect(codeOf(text).split("\n")).toEqual([
      "",
      "",
      "class Kept  {",
      "",
      "",
      "}",
    ]);
  });
});

describe("codeOf drops only the comments that sit outside strings", () => {
  it("keeps a slash-star inside a double-quoted string", () => {
    expect(codeOf('  val p = "/api/**"\n}')).toBe('  val p = "/api/**"\n}');
  });

  it("keeps a slash-star inside a triple-quoted string", () => {
    expect(codeOf('val r = """/* kept"""\n// gone')).toBe(
      'val r = """/* kept"""\n',
    );
  });

  it("keeps a slash-star inside a template string that spans lines", () => {
    const text = ["val t = `", "/* kept */", "`"].join("\n");
    expect(codeOf(text)).toBe(text);
  });

  it("keeps a double quote inside a char literal, so the comment after it is dropped", () => {
    expect(codeOf("val c = '\"' // gone")).toBe("val c = '\"' ");
  });
});

describe("unclosedCommentAt names the line where a block comment starts and never ends", () => {
  it("gives the line of a block comment that does not end", () => {
    expect(unclosedCommentAt("class A {\n}\n/* open\nclass B {")).toBe(3);
  });

  it("gives nothing for a block comment that ends", () => {
    expect(unclosedCommentAt("/* closed */\nclass A {")).toBeUndefined();
  });
});

describe("a path under src/main is app source even when a folder in it is named test", () => {
  const path = "apps/grants/src/main/kotlin/dev/kore/grants/test/Open.kt";

  it("counts the file as app source, not as a test", () => {
    expect(isAppSource(file(path, []))).toBe(true);
  });

  it("covers the file in the app flag rule", () => {
    expect(isCovered(file(path, []))).toBe(true);
  });
});

describe("gatesOnLine counts a gate only for the app's own flags", () => {
  it("reads the flag named by a conditional annotation with havingValue true", () => {
    const line =
      '@ConditionalOnProperty(name = ["grants.worker-identity.enabled"], havingValue = "true")';
    expect(gatesOnLine(line, "grants")).toEqual([
      "grants.worker-identity.enabled",
    ]);
  });

  it("reads no flag from an annotation with matchIfMissing", () => {
    const line =
      '@ConditionalOnProperty(name = ["grants.a"], havingValue = "true", matchIfMissing = true)';
    expect(gatesOnLine(line, "grants")).toEqual([]);
  });

  it("reads no gate from a branch whose condition is true or the flag", () => {
    const line = 'if (true || flags.isEnabled("grants.a")) {';
    expect(gatesOnLine(line, "grants")).toEqual([]);
  });

  it("reads no gate from a branch on the flag with other code beside it", () => {
    const line = '    if (flags.isEnabled("grants.a")) { worker.start() }';
    expect(gatesOnLine(line, "grants")).toEqual([]);
  });

  it("reads no gate from the annotation text inside a string", () => {
    const line = `val sample = """${GATE}"""`;
    expect(gatesOnLine(line, "grants")).toEqual([]);
  });

  it("reads no gate from an annotation indented under a class, which sits on a member", () => {
    const line = `    ${GATE}`;
    expect(gatesOnLine(line, "grants")).toEqual([]);
  });

  it("reads no gate from an annotation that names two flags", () => {
    const line =
      '@ConditionalOnProperty(name = ["grants.a", "grants.b"], havingValue = "true")';
    expect(gatesOnLine(line, "grants")).toEqual([]);
  });
});

describe("mentions finds a name only as a whole word", () => {
  it("does not find a name that is only the start of a longer identifier", () => {
    expect(mentions("class WorkerIdentityService {", "WorkerIdentity")).toBe(
      false,
    );
  });

  it("finds a name that stands alone", () => {
    expect(mentions("WorkerIdentity()", "WorkerIdentity")).toBe(true);
  });

  it("finds a name that a Kotlin string template interpolates with a dollar sign", () => {
    expect(
      mentions('"longer than $MAX_TEXT_LENGTH characters"', "MAX_TEXT_LENGTH"),
    ).toBe(true);
  });
});

describe("setsTrue reads a value of true only after the name", () => {
  it("finds a dotted flag name set to true", () => {
    expect(setsTrue("grants.a: true", "grants.a")).toBe(true);
  });

  it("does not find the same name set to false", () => {
    expect(setsTrue("grants.a: false", "grants.a")).toBe(false);
  });

  it("finds an environment name inside a Spring placeholder with a true default", () => {
    expect(setsTrue("${GRANTS_A:true}", "GRANTS_A")).toBe(true);
  });
});

describe("isCovered leaves out a migration and keeps tests, flag files and the OpenAPI file", () => {
  it("does not cover a migration under an app", () => {
    expect(
      isCovered(file("apps/grants/src/main/resources/db/V7__x.sql", [])),
    ).toBe(false);
  });

  it("covers a test, the flags file and an OpenAPI file", () => {
    for (const path of [
      "apps/grants/src/test/kotlin/X.kt",
      "apps/grants/flags.yaml",
      "apps/grants/openapi/grants.openapi.json",
    ]) {
      expect(isCovered(file(path, []))).toBe(true);
    }
  });
});

describe("settingsOf reads a setting that a YAML merge key brings in under its path", () => {
  it("reads a flag set to true in an anchor and merged under its flag path", () => {
    const text = [
      "base: &on",
      "  enabled: true",
      "grants:",
      "  worker:",
      "    <<: *on",
    ].join("\n");
    expect(
      settingsOf("apps/grants/src/main/resources/application.yaml", text),
    ).toEqual([
      { key: "base.enabled", value: true },
      { key: "grants.worker.enabled", value: true },
    ]);
  });
});

describe("envFormOf turns a flag name into its environment form", () => {
  it("drops the dots and the hyphens and upper-cases the name", () => {
    expect(envFormOf("grants.worker-identity.enabled")).toBe(
      "GRANTS_WORKERIDENTITY_ENABLED",
    );
  });
});

describe("settingsOf gives no settings for a YAML file whose merge key or alias cannot resolve", () => {
  it("gives nothing for a merge key that holds a scalar instead of a map", () => {
    expect(
      settingsOf(
        "apps/grants/src/main/resources/application.yaml",
        "grants:\n  <<: 5\n",
      ),
    ).toBeUndefined();
  });

  it("gives nothing for an alias that names no anchor", () => {
    expect(
      settingsOf(
        "apps/grants/src/main/resources/application.yaml",
        "grants:\n  enabled: *missing\n",
      ),
    ).toBeUndefined();
  });
});
