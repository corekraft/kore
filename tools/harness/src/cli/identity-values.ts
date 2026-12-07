import type {
  IdentityCommand,
  IdentityContext,
  IdentityEntry,
  IdentitySplit,
} from "./identity-check.js";
import type { RenderLines } from "./identity-values-render.js";
import type {
  Catalog,
  CatalogComponent,
  ValuesScope,
} from "./identity-values-scope.js";

export interface ValuesChartRender {
  renderLayers(
    commit: string,
    root: string,
    layers: readonly string[],
    sets: readonly string[],
    readBlob: (id: string) => string,
  ): string;
  templateFlags(
    commit: string,
    root: string,
    readBlob: (id: string) => string,
  ): readonly string[];
}

export interface ValuesRules {
  readonly catalogPath: string;
  scope(
    changed: readonly string[],
    base: Catalog,
    head: Catalog,
  ): ValuesScope | undefined;
  featureSetArgs(
    features: Readonly<Record<string, boolean>>,
    on?: readonly string[],
  ): string[];
  identicalModuloBaseNoise(lines: RenderLines): boolean;
}

export type ReadFile = (commit: string, path: string) => string;

export class ValuesUnreadableError extends Error {}

const NONE: ReadonlySet<string> = new Set();
const ENVIRONMENTS = ["local", "vps"] as const;

interface Overlay {
  readonly features: Readonly<Record<string, boolean>>;
  readonly componentValues?: Readonly<Record<string, readonly string[]>>;
}

type Read = (commit: string, path: string) => string;
type ReadBlob = (id: string) => string;

interface Io {
  readonly read: Read;
  readonly readBlob: ReadBlob;
}

const GIT_MISSING_OBJECT = 128;

function unreadable<T>(read: () => T): T {
  try {
    return read();
  } catch (error) {
    if (
      error instanceof Error &&
      "exitStatus" in error &&
      error.exitStatus === GIT_MISSING_OBJECT
    ) {
      throw new ValuesUnreadableError(
        `cannot read a file the check needs: ${error.message}`,
      );
    }
    throw error;
  }
}

function parsed<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ValuesUnreadableError("a catalog or overlay is not JSON");
  }
}

function valuesFlagsOf(catalog: Catalog, name: string): string[] {
  const component = catalog.components.find(
    (candidate) => candidate.name === name,
  );
  return Object.values(component?.valuesFlags ?? {});
}

function layersAt(
  component: CatalogComponent,
  overlayValues: readonly string[],
  features: Readonly<Record<string, boolean>>,
  root: string,
): string[] | undefined {
  const flags: Readonly<Record<string, string>> = component.valuesFlags ?? {};
  const layers = [...(component.values ?? []), ...overlayValues].filter(
    (path) => {
      const flag = flags[path];
      return flag === undefined || features[flag] === true;
    },
  );
  return layers.every((path) => path.startsWith(root))
    ? layers.map((path) => path.slice(root.length))
    : undefined;
}

export class IdentityValuesSplit implements IdentitySplit {
  private readonly render: ValuesChartRender;
  private readonly readFile: ReadFile;
  private readonly rules: ValuesRules;
  private readonly unrenderable: (error: unknown) => boolean;

  constructor(
    render: ValuesChartRender,
    readFile: ReadFile,
    rules: ValuesRules,
    unrenderable: (error: unknown) => boolean,
  ) {
    this.render = render;
    this.readFile = readFile;
    this.rules = rules;
    this.unrenderable = unrenderable;
  }

  proven(
    entries: readonly IdentityEntry[],
    context: IdentityContext,
  ): ReadonlySet<string> {
    try {
      return this.provenMove(entries, context);
    } catch (error) {
      if (this.unrenderable(error) || error instanceof ValuesUnreadableError) {
        return NONE;
      }
      throw error;
    }
  }

  private provenMove(
    entries: readonly IdentityEntry[],
    context: IdentityContext,
  ): ReadonlySet<string> {
    const io: Io = {
      read: (commit, path) => unreadable(() => this.readFile(commit, path)),
      readBlob: (id) => unreadable(() => context.readBlob(id)),
    };
    const catalogAt = (commit: string): Catalog =>
      parsed<Catalog>(io.read(commit, this.rules.catalogPath));
    const changed = entries.map((entry) => entry.path);
    const baseCatalog = catalogAt(context.base);
    const headCatalog = catalogAt(context.head);
    const scope = this.rules.scope(changed, baseCatalog, headCatalog);
    if (scope === undefined) {
      return NONE;
    }
    const gated = [
      ...valuesFlagsOf(baseCatalog, scope.component),
      ...valuesFlagsOf(headCatalog, scope.component),
    ];
    return this.sameRenders(scope, gated, context, io)
      ? new Set(changed.filter((path) => this.inScope(path, scope)))
      : NONE;
  }

  private inScope(path: string, scope: ValuesScope): boolean {
    return (
      (scope.catalogMoved && path === this.rules.catalogPath) ||
      path === `${scope.root}values.yaml` ||
      scope.layers.includes(path)
    );
  }

  private sameRenders(
    scope: ValuesScope,
    gated: readonly string[],
    context: IdentityContext,
    io: Io,
  ): boolean {
    const flags = [
      ...new Set([
        ...this.render.templateFlags(context.base, scope.root, io.readBlob),
        ...this.render.templateFlags(context.head, scope.root, io.readBlob),
        ...gated,
      ]),
    ].sort();
    const variants: string[][] = [
      [],
      ...flags.map((flag) => [flag]),
      ...(flags.length > 1 ? [flags] : []),
    ];
    return ENVIRONMENTS.every((environment) =>
      variants.every((on) => this.sameAt(environment, on, scope, context, io)),
    );
  }

  private sameAt(
    environment: (typeof ENVIRONMENTS)[number],
    on: readonly string[],
    scope: ValuesScope,
    context: IdentityContext,
    io: Io,
  ): boolean {
    const first = this.renderAt(context.base, environment, on, scope, io);
    const second = this.renderAt(context.base, environment, on, scope, io);
    const head = this.renderAt(context.head, environment, on, scope, io);
    if (first === undefined || second === undefined || head === undefined) {
      return false;
    }
    return this.rules.identicalModuloBaseNoise({
      baseFirst: first.split("\n"),
      baseSecond: second.split("\n"),
      base: first.split("\n"),
      head: head.split("\n"),
    });
  }

  private renderAt(
    commit: string,
    environment: (typeof ENVIRONMENTS)[number],
    on: readonly string[],
    scope: ValuesScope,
    io: Io,
  ): string | undefined {
    const overlay = parsed<Overlay>(
      io.read(commit, `infra/environments/${environment}/environment.yaml`),
    );
    const component = parsed<Catalog>(
      io.read(commit, this.rules.catalogPath),
    ).components.find((candidate) => candidate.name === scope.component);
    if (component === undefined) {
      return undefined;
    }
    const features = {
      ...overlay.features,
      ...Object.fromEntries(on.map((flag) => [flag, true])),
    };
    const layers = layersAt(
      component,
      overlay.componentValues?.[scope.component] ?? [],
      features,
      scope.root,
    );
    if (layers === undefined) {
      return undefined;
    }
    return this.render.renderLayers(
      commit,
      scope.root,
      layers,
      this.rules.featureSetArgs(overlay.features, on),
      io.readBlob,
    );
  }
}

export function committedFileReader(run: IdentityCommand): ReadFile {
  return (commit, path) =>
    run("git", [
      "--no-replace-objects",
      "cat-file",
      "blob",
      `${commit}:${path}`,
    ]);
}

export function valuesRenderOf(
  chart: {
    renderChart(
      commit: string,
      root: string,
      values: readonly string[],
      readBlob: (id: string) => string,
      layers?: readonly string[],
    ): string;
    chartFiles(
      commit: string,
      root: string,
      readBlob: (id: string) => string,
    ): { path: string; content: string }[];
  },
  gatingFlags: (templates: string) => string[],
): ValuesChartRender {
  return {
    renderLayers: (commit, root, layers, sets, readBlob) =>
      chart.renderChart(commit, root, sets, readBlob, layers),
    templateFlags: (commit, root, readBlob) =>
      gatingFlags(
        chart
          .chartFiles(commit, root, readBlob)
          .filter((file) => file.path.startsWith("templates/"))
          .map((file) => file.content)
          .join("\n"),
      ),
  };
}

export function unionSplit(...splits: readonly IdentitySplit[]): IdentitySplit {
  return {
    proven: (entries, context) =>
      new Set(splits.flatMap((split) => [...split.proven(entries, context)])),
  };
}
