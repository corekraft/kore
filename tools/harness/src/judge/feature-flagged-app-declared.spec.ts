import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { add, file } from "./tooling.fixtures.js";
import { NO_GATE_TEXTS } from "./upstream-gate.js";
import { assess } from "./verdict.js";

const FLAG = "grants.worker-identity.enabled";
const DIR = "apps/grants/src/main/kotlin/dev/kore/grants/worker";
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
      `feature-flagged, but WorkerIdentityAudit in ${AUDIT} loads with ${FLAG} off: no line gates it on that flag, and no gated file refers to it. Gate it behind the flag, or refer to it from a gated file, then rerun the precheck`,
    );
  });
});
