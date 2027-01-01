import type { ChangedFile } from "./diff.js";
import type { BaseOverlay } from "./hints.js";

export interface AppDeclaredSources {
  readonly declared: ReadonlyMap<
    string,
    ReadonlyMap<string, boolean | undefined>
  >;
  readonly texts: ReadonlyMap<string, string>;
}

export interface AppDeclaredGate {
  flag: string;
  file: string;
  line: number;
}

export interface AppDeclaredReading {
  gates: AppDeclaredGate[];
  refusals: string[];
}

const APP_SOURCE = /^apps\/([^/]+)\/.*\.(kt|java|[cm]?[jt]sx?)$/;
const TEST_PATH = /(^|\/)(test|testFixtures)\/|\.(spec|test)\.[cm]?[jt]sx?$/;
const QUOTED = /(["'`])([\w.-]+)\1/g;
const CONDITIONAL = /@ConditionalOnProperty\b/;
const HAVING_TRUE = /havingValue\s*=\s*["']true["']/;
const MATCH_IF_MISSING = /matchIfMissing/;
const BRANCH = /\b(if|when)\s*\(/;
const NEGATED = /!/;
const CLASS = /\bclass\s+([A-Za-z_]\w*)/g;

export const appOf = (file: ChangedFile): string =>
  APP_SOURCE.exec(file.path)?.[1] ?? "";

export const isAppSource = (file: ChangedFile): boolean =>
  !file.deleted && APP_SOURCE.test(file.path) && !TEST_PATH.test(file.path);

const textOf = (sources: AppDeclaredSources, file: ChangedFile): string =>
  sources.texts.get(file.path) ?? "";

function namesIn(line: string, app: string): string[] {
  return [...line.matchAll(QUOTED)]
    .map((m) => m[2] ?? "")
    .filter((name) => name.startsWith(`${app}.`));
}

function gatesOnLine(line: string, app: string): string[] {
  const annotated =
    CONDITIONAL.test(line) &&
    HAVING_TRUE.test(line) &&
    !MATCH_IF_MISSING.test(line);
  const branched = BRANCH.test(line) && !NEGATED.test(line);
  return annotated || branched ? namesIn(line, app) : [];
}

function gateLinesOf(
  text: string,
  app: string,
): { flag: string; line: number }[] {
  return text
    .split("\n")
    .flatMap((content, index) =>
      gatesOnLine(content, app).map((flag) => ({ flag, line: index + 1 })),
    );
}

function classesOf(text: string): string[] {
  return [...text.matchAll(CLASS)].map((m) => m[1] ?? "");
}

const mentions = (text: string, name: string): boolean =>
  new RegExp(`\\b${name}\\b`).test(text);

function gatedFiles(
  flag: string,
  app: string,
  sources: readonly ChangedFile[],
  texts: AppDeclaredSources,
): Set<string> {
  const gated = new Set(
    sources
      .filter((file) =>
        gateLinesOf(textOf(texts, file), app).some((g) => g.flag === flag),
      )
      .map((file) => file.path),
  );
  let grew = true;
  while (grew) {
    grew = false;
    for (const file of sources) {
      const names = classesOf(textOf(texts, file));
      const referred = sources.some(
        (other) =>
          gated.has(other.path) &&
          names.some((name) => mentions(textOf(texts, other), name)),
      );
      if (!gated.has(file.path) && referred) {
        gated.add(file.path);
        grew = true;
      }
    }
  }
  return gated;
}

function ungatedRefusals(
  flag: string,
  app: string,
  sources: readonly ChangedFile[],
  texts: AppDeclaredSources,
): string[] {
  const gated = gatedFiles(flag, app, sources, texts);
  return sources
    .filter((file) => !gated.has(file.path))
    .map((file) => {
      const subject = classesOf(textOf(texts, file))[0] ?? "the file";
      return `${subject} in ${file.path} loads with ${flag} off: no line gates it on that flag, and no gated file refers to it. Gate it behind the flag, or refer to it from a gated file, then rerun the precheck`;
    });
}

function flagRefusals(
  flag: string,
  declared: ReadonlyMap<string, boolean | undefined>,
  app: string,
  overlays: readonly BaseOverlay[],
): string[] {
  if (!declared.has(flag)) {
    return [
      `${flag} is not declared in apps/${app}/flags.yaml. Declare it there with the default false, then rerun the precheck`,
    ];
  }
  const value = declared.get(flag);
  if (value !== false) {
    const describe =
      value === undefined
        ? "no boolean default"
        : `the default ${String(value)}`;
    return [
      `${flag} has ${describe} in apps/${app}/flags.yaml, not false. Set it to false there, then rerun the precheck`,
    ];
  }
  const on = overlays
    .filter((o) => o.features?.[flag] === true)
    .map((o) => o.environment);
  if (on.length > 0) {
    return [
      `${flag} is on in ${on.join(", ")}. No environment file may turn it on, so take the turn-on out of this change, then rerun the precheck`,
    ];
  }
  return [];
}

function readApp(
  app: string,
  sources: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  texts: AppDeclaredSources,
): AppDeclaredReading {
  const hits = sources.flatMap((file) =>
    gateLinesOf(textOf(texts, file), app).map((g) => ({
      flag: g.flag,
      file: file.path,
      line: g.line,
    })),
  );
  const flags = [...new Set(hits.map((h) => h.flag))];
  const declared = texts.declared.get(app);
  if (flags.length === 0) {
    return { gates: [], refusals: [] };
  }
  if (declared === undefined) {
    return {
      gates: [],
      refusals: flags.map(
        (flag) =>
          `${flag} cannot be shown declared off, because apps/${app}/flags.yaml cannot be read at the head commit. Make it a JSON object whose flags list names each flag with its default, then rerun the precheck`,
      ),
    };
  }
  return flags.reduce<AppDeclaredReading>(
    (reading, flag) => {
      const own = flagRefusals(flag, declared, app, overlays);
      const refusals =
        own.length > 0 ? own : ungatedRefusals(flag, app, sources, texts);
      return {
        gates: [
          ...reading.gates,
          ...(refusals.length === 0 ? hits.filter((h) => h.flag === flag) : []),
        ],
        refusals: [...reading.refusals, ...refusals],
      };
    },
    { gates: [], refusals: [] },
  );
}

export function appDeclaredReadingOf(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  texts: AppDeclaredSources | undefined,
): AppDeclaredReading | undefined {
  if (texts === undefined) {
    return undefined;
  }
  const byApp = new Map<string, ChangedFile[]>();
  for (const file of files.filter(isAppSource)) {
    const app = appOf(file);
    byApp.set(app, [...(byApp.get(app) ?? []), file]);
  }
  const readings = [...byApp].map(([app, sources]) =>
    readApp(app, sources, overlays, texts),
  );
  const gates = readings.flatMap((r) => r.gates);
  const refusals = readings.flatMap((r) => r.refusals);
  return gates.length === 0 && refusals.length === 0
    ? undefined
    : { gates, refusals };
}
