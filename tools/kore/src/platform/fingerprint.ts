import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  absolute,
  externalDnsSecretVersionArgs,
  type Component,
  type Repository,
} from "../config/index.js";
import { helmUpgradeArgs } from "./helm.js";

/**
 * Values read from the live cluster when a release is applied, not rendered
 * from the repository. They are part of the release's desired state: the
 * fingerprint covers them, so a changed value upgrades the release.
 */
export interface HelmRuntime {
  /** external-dns's token version, the pod-template marker that rolls the pod on rotation (ADR 0075). */
  secretVersion?: string;
}

/** The Helm arguments the live values add; none when no value is read, as before the flag. */
export function helmRuntimeArgs(
  component: Component,
  runtime: HelmRuntime,
): string[] {
  return runtime.secretVersion === undefined
    ? []
    : externalDnsSecretVersionArgs(component.name, runtime.secretVersion);
}

/**
 * The arguments a release is upgraded with: the repository's upgrade arguments,
 * then the live values. The fingerprint is computed from the same list, so the
 * upgrade and the drift check always agree about the desired state.
 */
export function helmReleaseArgs(
  repository: Repository,
  component: Component,
  runtime: HelmRuntime = {},
): string[] {
  return [
    ...helmUpgradeArgs(repository, component),
    ...helmRuntimeArgs(component, runtime),
  ];
}

const prefix = "kore desired-state sha256:";

function chartFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? chartFiles(join(directory, entry.name))
        : [join(directory, entry.name)],
    )
    .sort();
}

/**
 * A digest of everything kore hands Helm for a release: the arguments, the
 * content of each `--values` file and, when a chart directory is given, the
 * content of every file in it. Paths are made relative so another checkout of
 * the same content yields the same digest. Only content that kore reproduces
 * from the repository goes in; a secret is never an argument, so none is hashed
 * or printed here. Kore stores the digest as the Helm revision description on
 * upgrade, so the release itself is the single owner of what it was deployed
 * from.
 */
export function argsFingerprint(
  args: readonly string[],
  chartDirectory?: string,
): string {
  const hash = createHash("sha256");
  const part = (label: string, value: string | Buffer) =>
    hash.update(`${label}\0${value.length}\0`).update(value).update("\0");
  args.forEach((arg, index) => {
    if (arg === "--values") {
      return;
    }
    if (args[index - 1] === "--values") {
      // A missing file is left for Helm to report; it names the file itself.
      part("values", existsSync(arg) ? readFileSync(arg) : "missing");
      return;
    }
    part("arg", arg);
  });
  if (
    chartDirectory !== undefined &&
    existsSync(chartDirectory) &&
    statSync(chartDirectory).isDirectory()
  ) {
    for (const file of chartFiles(chartDirectory)) {
      part("file", relative(chartDirectory, file));
      part("content", readFileSync(file));
    }
  }
  return `${prefix}${hash.digest("hex")}`;
}

/**
 * The fingerprint of a platform component's Helm release. The live values it
 * is upgraded with are part of it, so a rotated token is a changed desired state.
 */
export function desiredFingerprint(
  repository: Repository,
  component: Component,
  runtime: HelmRuntime = {},
): string {
  return argsFingerprint(
    helmReleaseArgs(repository, component, runtime),
    component.kind === "local-chart"
      ? absolute(repository, component.chart!)
      : undefined,
  );
}
