import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay, type Hints } from "./hints.js";
import { add, file } from "./tooling.fixtures.js";
import { NO_GATE_TEXTS } from "./upstream-gate.js";
import { assess } from "./verdict.js";

const FLAG = "grants.worker-identity.enabled";
const ROOT = "apps/grants";
const DIR = `${ROOT}/src/main/kotlin/dev/kore/grants/worker`;
const CONFIG = `${DIR}/WorkerIdentityConfig.kt`;
const SERVICE = `${DIR}/WorkerIdentityService.kt`;
const AUDIT = `${DIR}/WorkerIdentityAudit.kt`;
const GATE = `@ConditionalOnProperty(name = ["${FLAG}"], havingValue = "true")`;

const configText = [
  "package dev.kore.grants.worker",
  "",
  GATE,
  "class WorkerIdentityConfig {",
  "    fun workerIdentityService(): WorkerIdentityService = WorkerIdentityService()",
  "}",
].join("\n");
const serviceText = [
  "package dev.kore.grants.worker",
  "",
  "class WorkerIdentityService {",
  "}",
].join("\n");
const auditText = [
  "package dev.kore.grants.worker",
  "",
  "class WorkerIdentityAudit {",
  "}",
].join("\n");

const changed = (path: string, text: string): ChangedFile =>
  file(path, [text.split("\n").map((line) => add(line))]);

const OVERLAYS: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "nonprod", features: {} },
  { environment: "vps", features: {} },
];

type Declared = Map<string, Map<string, boolean | undefined>>;

const DECLARED: Declared = new Map([["grants", new Map([[FLAG, false]])]]);

const gatesWith = (texts: Record<string, string>, declared: Declared) => ({
  ...NO_GATE_TEXTS,
  appDeclared: { declared, texts: new Map(Object.entries(texts)) },
});

const hintsOf = (
  files: ChangedFile[],
  texts: Record<string, string>,
  overlays: BaseOverlay[] = OVERLAYS,
  declared: Declared = DECLARED,
) =>
  hintsFor("feature-flagged", files, overlays, [], gatesWith(texts, declared));

const mismatchOf = (
  files: ChangedFile[],
  texts: Record<string, string>,
  overlays: BaseOverlay[] = OVERLAYS,
  declared: Declared = DECLARED,
) =>
  assess("feature-flagged", hintsOf(files, texts, overlays, declared), files)
    .patternMismatch;

describe("feature-flagged accepts a gate on a flag that the app's own flags file declares off", () => {
  it("accepts a gated change and names the line that gates it", () => {
    const files = [changed(CONFIG, configText), changed(SERVICE, serviceText)];
    const texts = { [CONFIG]: configText, [SERVICE]: serviceText };
    expect(hintsOf(files, texts)).toMatchObject({ flagPresentAndOff: true });
    expect(hintsOf(files, texts)["appDeclaredFlags"]).toEqual([
      { flag: FLAG, file: CONFIG, line: 3 },
    ]);
    expect(mismatchOf(files, texts)).toBeUndefined();
  });

  it("refuses a gate on a flag that the app's flags file does not declare", () => {
    const files = [changed(CONFIG, configText)];
    expect(
      mismatchOf(
        files,
        { [CONFIG]: configText },
        OVERLAYS,
        new Map([["grants", new Map()]]),
      ),
    ).toBe(
      `feature-flagged, but ${FLAG} is not declared in apps/grants/flags.yaml. Declare it there with the default false, then rerun the precheck`,
    );
  });

  it("refuses a gate on a flag that the app's flags file declares with default true", () => {
    const files = [changed(CONFIG, configText)];
    expect(
      mismatchOf(
        files,
        { [CONFIG]: configText },
        OVERLAYS,
        new Map([["grants", new Map([[FLAG, true]])]]),
      ),
    ).toBe(
      `feature-flagged, but ${FLAG} has the default true in apps/grants/flags.yaml, not false. Set it to false there, then rerun the precheck`,
    );
  });

  it("refuses a gate on a flag that one environment file turns on", () => {
    const files = [changed(CONFIG, configText)];
    const turnedOn: BaseOverlay[] = [
      { environment: "local", features: {} },
      { environment: "nonprod", features: { [FLAG]: true } },
      { environment: "vps", features: {} },
    ];
    expect(mismatchOf(files, { [CONFIG]: configText }, turnedOn)).toBe(
      `feature-flagged, but ${FLAG} is on in nonprod. No environment file may turn it on, so take the turn-on out of this change, then rerun the precheck`,
    );
  });

  it("refuses a changed class that loads with the flag off", () => {
    const files = [
      changed(CONFIG, configText),
      changed(SERVICE, serviceText),
      changed(AUDIT, auditText),
    ];
    const texts = {
      [CONFIG]: configText,
      [SERVICE]: serviceText,
      [AUDIT]: auditText,
    };
    expect(mismatchOf(files, texts)).toBe(
      `feature-flagged, but WorkerIdentityAudit in ${AUDIT} loads with ${FLAG} off: no line gates it on that flag, and no gated class refers to it. Gate it behind the flag, or refer to it from a gated class, then rerun the precheck`,
    );
  });
});

const MIGRATION = `${ROOT}/src/main/resources/db/migration/V7__worker_identity.sql`;
const CHART = `${ROOT}/charts/workload/values.yaml`;
const OVERLAY_FLAGS = "infra/environments/nonprod/flags/grants.json";
const ENV_FORM = "GRANTS_WORKERIDENTITY_ENABLED";

const readingWith = (
  files: ChangedFile[],
  texts: Record<string, string>,
  config: Record<string, string> = {},
) =>
  hintsFor("feature-flagged", files, OVERLAYS, [], {
    ...NO_GATE_TEXTS,
    appDeclared: {
      declared: DECLARED,
      texts: new Map(Object.entries(texts)),
      config: new Map(Object.entries(config)),
    },
  });

const answerOf = (hints: Hints, files: ChangedFile[]) =>
  assess("feature-flagged", hints, files).patternMismatch;

describe("feature-flagged refuses each changed file that the app flag rule does not cover", () => {
  it("refuses a changed migration that sits beside a gated class, and names the migration", () => {
    const files = [
      changed(CONFIG, configText),
      changed(MIGRATION, "create table worker_identity (id integer);"),
    ];
    expect(mismatchOf(files, { [CONFIG]: configText })).toBe(
      `feature-flagged, but ${MIGRATION} is a changed behaviour file that the app flag rule does not cover, so it cannot be shown to keep the flag off. Move it to its own pull request, then rerun the precheck`,
    );
  });
});

describe("feature-flagged reads off only from the declared default, the overlays and the head application config", () => {
  it("refuses a gate whose flag the head application config sets to true, and names the config file", () => {
    const files = [changed(CONFIG, configText)];
    expect(
      answerOf(
        readingWith(
          files,
          { [CONFIG]: configText },
          {
            [`${ROOT}/src/main/resources/application.yaml`]: `${FLAG}: true\n`,
          },
        ),
        files,
      ),
    ).toBe(
      `feature-flagged, but ${FLAG} has the value true in ${ROOT}/src/main/resources/application.yaml at head, not false. Set it to false there, or remove that line, then rerun the precheck`,
    );
  });

  it("refuses a changed line that turns on the environment form of the flag", () => {
    const files = [
      changed(CONFIG, configText),
      changed(CHART, `${ENV_FORM}: "true"`),
    ];
    expect(mismatchOf(files, { [CONFIG]: configText })).toContain(
      `${FLAG} is set to true through ${ENV_FORM} at ${CHART}:1. Take the turn-on out of this change, then rerun the precheck`,
    );
  });
});

describe("feature-flagged counts a gate for the class it stands on", () => {
  it("refuses a second class in a gated file that has no gate and no reference", () => {
    const text = `${configText}\nclass WorkerIdentityExtra {\n}`;
    const files = [changed(CONFIG, text)];
    expect(mismatchOf(files, { [CONFIG]: text })).toBe(
      `feature-flagged, but WorkerIdentityExtra in ${CONFIG} loads with ${FLAG} off: no line gates it on that flag, and no gated class refers to it. Gate it behind the flag, or refer to it from a gated class, then rerun the precheck`,
    );
  });
});

describe("feature-flagged does not count a gate or a name in a comment or an import line", () => {
  it("does not count a gate that only appears in a comment", () => {
    const commented = [
      "package dev.kore.grants.worker",
      "",
      `// ${GATE}`,
      "class WorkerIdentityConfig {",
      "}",
    ].join("\n");
    const files = [changed(CONFIG, commented)];
    expect(hintsOf(files, { [CONFIG]: commented })).not.toMatchObject({
      flagPresentAndOff: true,
    });
    expect(mismatchOf(files, { [CONFIG]: commented })).toBe(
      "feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay",
    );
  });

  it("does not count a class that a gated class only names in an import line", () => {
    const imported = [
      "package dev.kore.grants.worker",
      "",
      "import dev.kore.grants.worker.WorkerIdentityAudit",
      GATE,
      "class WorkerIdentityConfig {",
      "}",
    ].join("\n");
    const files = [changed(CONFIG, imported), changed(AUDIT, auditText)];
    expect(mismatchOf(files, { [CONFIG]: imported, [AUDIT]: auditText })).toBe(
      `feature-flagged, but WorkerIdentityAudit in ${AUDIT} loads with ${FLAG} off: no line gates it on that flag, and no gated class refers to it. Gate it behind the flag, or refer to it from a gated class, then rerun the precheck`,
    );
  });
});

describe("feature-flagged lists a class that a gated class reaches by reference", () => {
  it("accepts a class that a gated class names and lists it as reached from that line", () => {
    const files = [changed(CONFIG, configText), changed(SERVICE, serviceText)];
    const hints = hintsOf(files, {
      [CONFIG]: configText,
      [SERVICE]: serviceText,
    });
    expect(
      mismatchOf(files, { [CONFIG]: configText, [SERVICE]: serviceText }),
    ).toBeUndefined();
    expect(hints["appDeclaredReached"]).toEqual([
      `WorkerIdentityService in ${SERVICE}: reached by reference from ${CONFIG}:5`,
    ]);
  });
});

describe("feature-flagged keeps an upstream acceptance when the change also holds an app branch", () => {
  it("keeps a change accepted that an enforced upstream gate accepts, though the app branch refuses", () => {
    const files = [changed(CONFIG, configText), changed(AUDIT, auditText)];
    const hints = {
      ...hintsOf(files, { [CONFIG]: configText, [AUDIT]: auditText }),
      upstreamGates: [
        { name: "workerIdentityService", path: CONFIG, flags: [FLAG] },
      ],
      upstreamMode: "enforce",
    };
    expect(assess("feature-flagged", hints, files)).toMatchObject({
      patternMatches: true,
    });
  });

  it("gives an overlay that turns the flag on the same answer with or without the app reading", () => {
    const files = [file(OVERLAY_FLAGS, [[add(`    "${FLAG}": true`)]])];
    const before = assess(
      "feature-flagged",
      hintsFor("feature-flagged", files, OVERLAYS, [], NO_GATE_TEXTS),
      files,
    ).patternMismatch;
    expect(answerOf(readingWith(files, {}), files)).toBe(before);
  });
});
