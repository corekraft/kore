import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { appDeclaredReadingOf } from "./app-declared-flags.js";
import type { ChangedFile } from "./diff.js";
import { add, file } from "./tooling.fixtures.js";

const FLAG = "grants.a";
const PATH = "apps/grants/src/main/kotlin/dev/kore/grants/Worker.kt";
const OLD = "apps/grants/src/main/kotlin/dev/kore/grants/Old.kt";
const GATE = `@ConditionalOnProperty(name = ["${FLAG}"], havingValue = "true")`;

const sources = {
  declared: new Map([["grants", new Map([[FLAG, false]])]]),
  texts: new Map([[PATH, [GATE, "class Worker {", "}"].join("\n")]]),
};

const deleted = (path: string): ChangedFile => ({
  ...file(path, []),
  deleted: true,
});

describe("appDeclaredReadingOf reads no gate from a change that holds no app gate", () => {
  it("returns no reading when no changed file holds a gate", () => {
    expect(
      appDeclaredReadingOf([file("docs/notes.md", [[add("text")]])], [], {
        declared: new Map(),
        texts: new Map(),
      }),
    ).toBeUndefined();
  });
});

describe("appDeclaredReadingOf counts a gate the app declares false", () => {
  it("gives the gate's flag, file and line, and no refusal", () => {
    expect(
      appDeclaredReadingOf([file(PATH, [[add(GATE)]])], [], sources),
    ).toEqual({
      gates: [{ flag: FLAG, file: PATH, line: 1 }],
      refusals: [],
      reached: [],
    });
  });
});

const PUT_ON_CLASS =
  "put @ConditionalOnProperty on the class, or move the gated part into its own class";

const bodySources = (body: string) => ({
  declared: sources.declared,
  texts: new Map([[PATH, body]]),
});

describe("appDeclaredReadingOf refuses a class whose only gate is a branch, with its line", () => {
  it("gives no gate and names the class, the flag and the line of the branch", () => {
    const body = [
      "package dev.kore.grants",
      "",
      "class Worker {",
      '    if (flags.isEnabled("grants.a")) start()',
      "}",
    ].join("\n");
    expect(
      appDeclaredReadingOf([file(PATH, [])], [], bodySources(body)),
    ).toEqual({
      gates: [],
      refusals: [
        `Worker in ${PATH} gates ${FLAG} in a branch at line 4: ${PUT_ON_CLASS}, then rerun the precheck`,
      ],
      reached: [],
    });
  });
});

describe("appDeclaredReadingOf refuses a class whose only gate is a member, with its line", () => {
  it("gives no gate and names the class, the flag and the line of the annotation", () => {
    const body = [
      "package dev.kore.grants",
      "",
      "class Worker {",
      `    ${GATE}`,
      "    fun start(): Int = 1",
      "}",
    ].join("\n");
    expect(
      appDeclaredReadingOf([file(PATH, [])], [], bodySources(body)),
    ).toEqual({
      gates: [],
      refusals: [
        `Worker in ${PATH} gates ${FLAG} on a member at line 4: ${PUT_ON_CLASS}, then rerun the precheck`,
      ],
      reached: [],
    });
  });
});

describe("appDeclaredReadingOf refuses a deleted source file, named by its path", () => {
  it("names the deleted file in a refusal", () => {
    const reading = appDeclaredReadingOf(
      [file(PATH, [[add(GATE)]]), deleted(OLD)],
      [],
      sources,
    );
    expect(reading?.refusals).toContain(
      `${OLD} is a deleted source file that the app flag rule does not cover, so it cannot be shown to keep the flag off. Move it to its own pull request, then rerun the precheck`,
    );
  });
});

const WORKER = "grants.worker-identity.enabled";
const WORKER_GATE = `@ConditionalOnProperty(name = ["${WORKER}"], havingValue = "true")`;
const WORKER_CLASS = [WORKER_GATE, "class Worker {", "}"].join("\n");
const CONFIG_PATH = "apps/grants/src/main/resources/application.yaml";
const PROPERTIES_PATH =
  "apps/grants/src/main/resources/application-local.properties";
const PLACEHOLDER = "${GRANTS_WORKER_IDENTITY:true}";
const REAL_CONFIG = readFileSync(
  fileURLToPath(
    new URL(
      "../../../../apps/grants/src/main/resources/application.yaml",
      import.meta.url,
    ),
  ),
  "utf8",
);
const WORKER_OFF = "  worker-identity:\n    enabled: false";
const REAL_CONFIG_ENABLED = REAL_CONFIG.replace(
  WORKER_OFF,
  WORKER_OFF.replace("false", "true"),
);

const withConfig = (config: Record<string, string | undefined>) => ({
  declared: new Map([["grants", new Map([[WORKER, false]])]]),
  texts: new Map([[PATH, WORKER_CLASS]]),
  config: new Map(Object.entries(config)),
});

const workerGate = [file(PATH, [[add(WORKER_GATE)]])];

const refusalsWith = (config: Record<string, string | undefined>) =>
  appDeclaredReadingOf(workerGate, [], withConfig(config))?.refusals;

const setTrueMessage = (path: string, shown: string) =>
  `${WORKER} has the value ${shown} in ${path} at head, not false. Set it to false there, or remove that line, then rerun the precheck`;

describe("appDeclaredReadingOf reads the app config of every YAML document, nested, flat or mixed", () => {
  it("refuses the real application.yaml of apps/grants with worker-identity enabled set to true, and names the file", () => {
    expect(REAL_CONFIG_ENABLED).not.toBe(REAL_CONFIG);
    expect(refusalsWith({ [CONFIG_PATH]: REAL_CONFIG_ENABLED })).toEqual([
      setTrueMessage(CONFIG_PATH, "true"),
    ]);
  });

  it("accepts the real application.yaml of apps/grants as it stands, with worker-identity enabled false", () => {
    expect(refusalsWith({ [CONFIG_PATH]: REAL_CONFIG })).toEqual([]);
  });

  it("refuses a flag set to true in a second YAML document, through a nested path", () => {
    const text = [
      "spring:",
      "  application:",
      "    name: grants",
      "---",
      "grants:",
      "  worker-identity:",
      "    enabled: true",
      "",
    ].join("\n");
    expect(refusalsWith({ [CONFIG_PATH]: text })).toEqual([
      setTrueMessage(CONFIG_PATH, "true"),
    ]);
  });

  it("refuses a flag set to true through a mixed path", () => {
    const text = "grants.worker-identity:\n  enabled: true\n";
    expect(refusalsWith({ [CONFIG_PATH]: text })).toEqual([
      setTrueMessage(CONFIG_PATH, "true"),
    ]);
  });

  it("refuses a flag set to true under the camel case spelling of its setting path", () => {
    const text = "grants:\n  workerIdentity:\n    enabled: true\n";
    expect(refusalsWith({ [CONFIG_PATH]: text })).toEqual([
      setTrueMessage(CONFIG_PATH, "true"),
    ]);
  });

  it("refuses a placeholder whose default is true, and shows its value", () => {
    const text = `grants:\n  worker-identity:\n    enabled: ${PLACEHOLDER}\n`;
    expect(refusalsWith({ [CONFIG_PATH]: text })).toEqual([
      setTrueMessage(CONFIG_PATH, JSON.stringify(PLACEHOLDER)),
    ]);
  });

  it("refuses a properties file that sets the flag to a placeholder whose default is true", () => {
    const text = `${WORKER}=${PLACEHOLDER}\n`;
    expect(refusalsWith({ [PROPERTIES_PATH]: text })).toEqual([
      setTrueMessage(PROPERTIES_PATH, JSON.stringify(PLACEHOLDER)),
    ]);
  });

  it("refuses a config file that does not parse, and names it", () => {
    expect(refusalsWith({ [CONFIG_PATH]: "grants: [unclosed\n" })).toEqual([
      `${CONFIG_PATH} does not parse at head, so the app flag rule cannot read ${WORKER} there. Fix its syntax, then rerun the precheck`,
    ]);
  });

  it("refuses a config file whose merge key holds a scalar, and names it instead of a raw YAML error", () => {
    expect(refusalsWith({ [CONFIG_PATH]: "grants:\n  <<: 5\n" })).toEqual([
      `${CONFIG_PATH} does not parse at head, so the app flag rule cannot read ${WORKER} there. Fix its syntax, then rerun the precheck`,
    ]);
  });

  it("refuses a config file that cannot be read at head, and names it", () => {
    expect(refusalsWith({ [CONFIG_PATH]: undefined })).toEqual([
      `${CONFIG_PATH} cannot be read at the head commit, so the app flag rule cannot show ${WORKER} off in it. Make it readable at head, then rerun the precheck`,
    ]);
  });
});

const OTHER = "apps/other/src/main/kotlin/dev/kore/other/Plain.kt";
const LOST = "apps/grants/src/main/kotlin/dev/kore/grants/Lost.kt";

describe("appDeclaredReadingOf refuses the changed source of an app with no gate while another app has one", () => {
  it("names each changed file of the ungated app, and keeps the gated app's reading", () => {
    const reading = appDeclaredReadingOf(
      [file(PATH, [[add(WORKER_GATE)]]), file(OTHER, [[add("class Plain {")]])],
      [],
      {
        declared: new Map([["grants", new Map([[WORKER, false]])]]),
        texts: new Map([
          [PATH, WORKER_CLASS],
          [OTHER, "class Plain {"],
        ]),
      },
    );
    expect(reading?.refusals).toEqual([
      `${OTHER} is a changed behaviour file of apps/other, which holds no flag gate while another app in this change does, so the app flag rule cannot show it keeps a flag off. Move it to its own pull request, then rerun the precheck`,
    ]);
    expect(reading?.gates).toEqual([{ flag: WORKER, file: PATH, line: 1 }]);
  });
});

describe("appDeclaredReadingOf refuses a changed source whose text cannot be read at head, and names it", () => {
  it("refuses the unreadable file by its path, and does not skip it", () => {
    const reading = appDeclaredReadingOf(
      [file(PATH, [[add(WORKER_GATE)]]), file(LOST, [[add("class Lost {")]])],
      [],
      {
        declared: new Map([["grants", new Map([[WORKER, false]])]]),
        texts: new Map([[PATH, WORKER_CLASS]]),
      },
    );
    expect(reading?.refusals).toEqual([
      `${LOST} cannot be read at the head commit, so the app flag rule cannot count the classes in it. Make it readable at head, then rerun the precheck`,
    ]);
  });
});

const unplacedAt = (body: string) =>
  appDeclaredReadingOf([file(PATH, [[add(WORKER_GATE)]])], [], {
    declared: new Map([["grants", new Map([[WORKER, false]])]]),
    texts: new Map([[PATH, body]]),
  })?.refusals;

describe("appDeclaredReadingOf refuses a top-level line that no gated class reaches", () => {
  it("refuses a top-level value before the first class, and names it", () => {
    const body = [
      "package dev.kore.grants",
      "",
      "val unused = 1",
      "",
      WORKER_GATE,
      "class Worker {",
      "}",
    ].join("\n");
    expect(unplacedAt(body)).toEqual([
      `unused in ${PATH} loads with ${WORKER} off: no line gates it on that flag, and no gated class refers to it. Gate it behind the flag, or refer to it from a gated class, then rerun the precheck`,
    ]);
  });
});

describe("appDeclaredReadingOf refuses a framework-loaded class that a gated class refers to", () => {
  it("refuses the framework-loaded class by name, and says the framework loads it", () => {
    const body = [
      "package dev.kore.grants",
      "",
      "@Service",
      "class Helper {",
      "}",
      "",
      WORKER_GATE,
      "class Worker {",
      "    fun make(): Helper = Helper()",
      "}",
    ].join("\n");
    expect(unplacedAt(body)).toEqual([
      `Helper in ${PATH} loads with ${WORKER} off: the framework loads it, and no line gates it on that flag. Gate it behind the flag, then rerun the precheck`,
    ]);
  });
});
