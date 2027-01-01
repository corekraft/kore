import type { ChangedFile } from "./diff.js";
import type { BaseOverlay } from "./hints.js";
import {
  appOf,
  defaultValueOf,
  envFormOf,
  isAppFlagsFile,
  isAppSource,
  isCovered,
  isFalseValue,
  isOff,
  lineCommentsOut,
  loneValueOf,
  relaxedFormOf,
  setsTrue,
  settingsOf,
  valueText,
} from "./app-declared-source.js";
import {
  placeUnits,
  scanApp,
  subjectOf,
  type AppScan,
  type Near,
  type Unit,
} from "./app-declared-units.js";
import { nonTestSources } from "./source-kind.js";

export interface AppDeclaredSources {
  readonly declared: ReadonlyMap<
    string,
    ReadonlyMap<string, boolean | undefined>
  >;
  readonly texts: ReadonlyMap<string, string>;
  readonly config?: ReadonlyMap<string, string | undefined>;
}

export interface AppDeclaredGate {
  flag: string;
  file: string;
  line: number;
}

export interface AppDeclaredReading {
  gates: AppDeclaredGate[];
  refusals: string[];
  reached: string[];
}

interface ReadingContext {
  files: readonly ChangedFile[];
  overlays: readonly BaseOverlay[];
  sources: AppDeclaredSources;
  newPaths: ReadonlySet<string>;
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

function configRefusals(
  flag: string,
  app: string,
  config: ReadonlyMap<string, string | undefined> | undefined,
): string[] {
  if (config === undefined) {
    return [];
  }
  const env = envFormOf(flag);
  return [...config]
    .filter(([path]) => path.startsWith(`apps/${app}/`))
    .flatMap(([path, text]) => {
      if (text === undefined) {
        return [
          `${path} cannot be read at the head commit, so the app flag rule cannot show ${flag} off in it. Make it readable at head, then rerun the precheck`,
        ];
      }
      const settings = settingsOf(path, text);
      if (settings === undefined) {
        return [
          `${path} does not parse at head, so the app flag rule cannot read ${flag} there. Fix its syntax, then rerun the precheck`,
        ];
      }
      const relaxed = relaxedFormOf(flag);
      return settings
        .filter(
          ({ key, value }) =>
            (relaxedFormOf(key) === relaxed || key === env) && !isOff(value),
        )
        .map(
          ({ value }) =>
            `${flag} has the value ${JSON.stringify(value)} in ${path} at head, not false. Set it to false there, or remove that line, then rerun the precheck`,
        );
    });
}

function unplacedRefusal(flag: string, unit: Unit): string {
  return unit.framework
    ? `${subjectOf(unit)} in ${unit.file} loads with ${flag} off: the framework loads it, and no line gates it on that flag. Gate it behind the flag, then rerun the precheck`
    : `${subjectOf(unit)} in ${unit.file} loads with ${flag} off: no line gates it on that flag, and no gated class refers to it. Gate it behind the flag, or refer to it from a gated class, then rerun the precheck`;
}

function nearRefusal(flag: string, unit: Unit, near: Near): string {
  const where = near.kind === "branch" ? "in a branch" : "on a member";
  return `${subjectOf(unit)} in ${unit.file} gates ${flag} ${where} at line ${near.line}: put @ConditionalOnProperty on the class, or move the gated part into its own class, then rerun the precheck`;
}

function unplacedRefusals(
  flag: string,
  unit: Unit,
  near: readonly Near[],
): string[] {
  const found = near.filter((n) => n.flag === flag && n.key === unit.key);
  return found.length > 0
    ? found.map((n) => nearRefusal(flag, unit, n))
    : [unplacedRefusal(flag, unit)];
}

function envFormRefusals(
  flag: string,
  files: readonly ChangedFile[],
): string[] {
  const env = envFormOf(flag);
  return nonTestSources(files).flatMap((file) =>
    file.addedLines
      .filter(({ text }) => setsTrue(lineCommentsOut(text), env))
      .map(
        ({ line }) =>
          `${flag} is set to true through ${env} at ${file.path}:${line}. Take the turn-on out of this change, then rerun the precheck`,
      ),
  );
}

function defaultRefusal(path: string, line: number, value: string): string {
  const verb = value === "true" ? "turns" : "can turn";
  return `${path} sets a default to ${value} at line ${line}. A default of ${value} ${verb} its flag on, so set that default back to false there, then rerun the precheck`;
}

function defaultRefusals(files: readonly ChangedFile[]): string[] {
  return files.filter(isAppFlagsFile).flatMap((file) => {
    const added = new Map(
      file.addedLines.map(({ line, text }) => [line, text]),
    );
    return file.addedLines.flatMap(({ line, text }) => {
      const value = defaultValueOf(text);
      if (value === "") {
        const next = added.get(line + 1);
        return next !== undefined && isFalseValue(valueText(next))
          ? []
          : [
              `${file.path} sets a default at line ${line}, and the value of that default is not shown false on the next line. Write the default on one line as "default": false, then rerun the precheck`,
            ];
      }
      if (value !== undefined) {
        return isFalseValue(value)
          ? []
          : [defaultRefusal(file.path, line, value)];
      }
      const lone = loneValueOf(text);
      const afterSplitKey = defaultValueOf(added.get(line - 1) ?? "") === "";
      return lone === undefined || afterSplitKey
        ? []
        : [
            `${file.path} adds the value ${lone} at line ${line}, which can be a default that turns its flag on. Set that default back to false there, then rerun the precheck`,
          ];
    });
  });
}

function readFlag(
  flag: string,
  scan: AppScan,
  context: ReadingContext,
): AppDeclaredReading {
  const declared = context.sources.declared.get(scan.app);
  const placed = placeUnits(flag, scan);
  const unplaced = scan.units
    .filter((unit) => !placed.has(unit.key))
    .flatMap((unit) => unplacedRefusals(flag, unit, scan.near));
  const reached = scan.units.flatMap((unit) => {
    const from = placed.get(unit.key)?.reached;
    return from === undefined || context.newPaths.has(unit.file)
      ? []
      : [
          `${subjectOf(unit)} in ${unit.file}: reached by reference from ${from.file}:${from.line}`,
        ];
  });
  return {
    gates: scan.gates
      .filter((gate) => gate.flag === flag)
      .map(({ file, line }) => ({ flag, file, line })),
    refusals: [
      ...(declared === undefined
        ? [
            `${flag} cannot be shown declared off, because apps/${scan.app}/flags.yaml cannot be read at the head commit. Make it a JSON object whose flags list names each flag with its default, then rerun the precheck`,
          ]
        : flagRefusals(flag, declared, scan.app, context.overlays)),
      ...configRefusals(flag, scan.app, context.sources.config),
      ...envFormRefusals(flag, context.files),
      ...unplaced,
    ],
    reached,
  };
}

const reachedHint = (reading: AppDeclaredReading) =>
  reading.reached.length === 0 ? {} : { appDeclaredReached: reading.reached };

export const appAccepted = (reading: AppDeclaredReading) => ({
  appDeclaredFlags: reading.gates,
  ...reachedHint(reading),
});

export const appRefused = (reading: AppDeclaredReading) => ({
  appDeclaredRefusals: reading.refusals,
  ...reachedHint(reading),
});

function uncoveredRefusals(files: readonly ChangedFile[]): string[] {
  return nonTestSources(files)
    .filter((file) => !isCovered(file))
    .map(
      (file) =>
        `${file.path} is a ${file.deleted ? "deleted source file" : "changed behaviour file"} that the app flag rule does not cover, so it cannot be shown to keep the flag off. Move it to its own pull request, then rerun the precheck`,
    );
}

function ungatedRefusals(
  files: readonly ChangedFile[],
  scan: AppScan,
): string[] {
  return files
    .filter((file) => isAppSource(file) && appOf(file) === scan.app)
    .map(
      (file) =>
        `${file.path} is a changed behaviour file of apps/${scan.app}, which holds no flag gate while another app in this change does, so the app flag rule cannot show it keeps a flag off. Move it to its own pull request, then rerun the precheck`,
    );
}

function unreadableRefusals(scan: AppScan): string[] {
  return scan.unreadable.map(
    (path) =>
      `${path} cannot be read at the head commit, so the app flag rule cannot count the classes in it. Make it readable at head, then rerun the precheck`,
  );
}

export function appDeclaredReadingOf(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  sources: AppDeclaredSources | undefined,
): AppDeclaredReading | undefined {
  if (sources === undefined) {
    return undefined;
  }
  const scans = [...new Set(files.filter(isAppSource).map(appOf))].map((app) =>
    scanApp(app, files, sources.texts),
  );
  const gated = scans.filter(
    (scan) => scan.gates.length + scan.near.length > 0,
  );
  if (gated.length === 0) {
    return undefined;
  }
  const context: ReadingContext = {
    files,
    overlays,
    sources,
    newPaths: new Set(
      files.filter((f) => f.status === "added").map((f) => f.path),
    ),
  };
  const readings = gated.flatMap((scan) =>
    [
      ...new Set([
        ...scan.gates.map((gate) => gate.flag),
        ...scan.near.map((near) => near.flag),
      ]),
    ].map((flag) => readFlag(flag, scan, context)),
  );
  return {
    gates: readings.flatMap((r) => r.gates),
    refusals: [
      ...uncoveredRefusals(files),
      ...defaultRefusals(files),
      ...scans
        .filter((scan) => scan.gates.length + scan.near.length === 0)
        .flatMap((scan) => ungatedRefusals(files, scan)),
      ...scans.flatMap(unreadableRefusals),
      ...scans.flatMap((scan) => scan.refusals),
      ...readings.flatMap((r) => r.refusals),
    ],
    reached: readings.flatMap((r) => r.reached),
  };
}
