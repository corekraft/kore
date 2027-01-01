import type { ChangedFile } from "./diff.js";
import type { BaseOverlay } from "./hints.js";
import {
  appOf,
  envFormOf,
  escapeRegex,
  isAppSource,
  isCovered,
  lineCommentsOut,
} from "./app-declared-source.js";
import {
  placeUnits,
  scanApp,
  subjectOf,
  type AppScan,
} from "./app-declared-units.js";
import { nonTestSources } from "./source-kind.js";

export interface AppDeclaredSources {
  readonly declared: ReadonlyMap<
    string,
    ReadonlyMap<string, boolean | undefined>
  >;
  readonly texts: ReadonlyMap<string, string>;
  readonly config?: ReadonlyMap<string, string>;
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
  config: string | undefined,
): string[] {
  if (config === undefined) {
    return [];
  }
  const env = envFormOf(flag);
  const turnedOn = new RegExp(
    `(?:${escapeRegex(flag)}|${env})["']?\\s*[:=]\\s*["']?true\\b|\\$\\{${env}:true\\}`,
  );
  const code = config
    .split("\n")
    .map((line) => lineCommentsOut(line))
    .join("\n");
  return turnedOn.test(code)
    ? [
        `${flag} is set to true in the application config of apps/${app} at head. Set it to false there, or remove that line, then rerun the precheck`,
      ]
    : [];
}

function envFormRefusals(
  flag: string,
  files: readonly ChangedFile[],
): string[] {
  const env = envFormOf(flag);
  const turnedOn = new RegExp(
    `(?<![\\w])${env}["']?\\s*[:=]\\s*["']?true\\b|\\$\\{${env}:true\\}`,
  );
  return nonTestSources(files).flatMap((file) =>
    file.addedLines
      .filter(({ text }) => turnedOn.test(lineCommentsOut(text)))
      .map(
        ({ line }) =>
          `${flag} is set to true through ${env} at ${file.path}:${line}. Take the turn-on out of this change, then rerun the precheck`,
      ),
  );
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
    .map(
      (unit) =>
        `${subjectOf(unit)} in ${unit.file} loads with ${flag} off: no line gates it on that flag, and no gated class refers to it. Gate it behind the flag, or refer to it from a gated class, then rerun the precheck`,
    );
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
      ...configRefusals(flag, scan.app, context.sources.config?.get(scan.app)),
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
  if (scans.every((scan) => scan.gates.length === 0)) {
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
  const readings = scans.flatMap((scan) =>
    [...new Set(scan.gates.map((gate) => gate.flag))].map((flag) =>
      readFlag(flag, scan, context),
    ),
  );
  return {
    gates: readings.flatMap((r) => r.gates),
    refusals: [
      ...uncoveredRefusals(files),
      ...readings.flatMap((r) => r.refusals),
    ],
    reached: readings.flatMap((r) => r.reached),
  };
}
