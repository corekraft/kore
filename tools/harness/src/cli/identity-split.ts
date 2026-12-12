import type {
  IdentityContext,
  IdentityEntry,
  IdentitySplit,
} from "./identity-check.js";

export type ChartFixtures = ReadonlyMap<string, readonly (readonly string[])[]>;

export interface ChartRenderer {
  renderChart(
    commit: string,
    root: string,
    values: readonly string[],
    readBlob: (id: string) => string,
  ): string;
}

const NONE: ReadonlySet<string> = new Set();
const TEMPLATES = /^(.+?\/)templates\//u;
const REGULAR = new Set(["000000", "100644", "100755"]);
const SOURCE_HEADER = /^# Source: .*\n/gmu;

export class IdentityChartSplit implements IdentitySplit {
  private readonly renderer: ChartRenderer;
  private readonly fixtures: ChartFixtures;
  private readonly unrenderable: (error: unknown) => boolean;

  constructor(
    renderer: ChartRenderer,
    fixtures: ChartFixtures,
    unrenderable: (error: unknown) => boolean,
  ) {
    this.renderer = renderer;
    this.fixtures = fixtures;
    this.unrenderable = unrenderable;
  }

  proven(
    entries: readonly IdentityEntry[],
    context: IdentityContext,
  ): ReadonlySet<string> {
    const root = chartRoot(entries);
    const values =
      root === undefined ? undefined : this.fixtures.get(root.slice(0, -1));
    if (root === undefined || values === undefined) {
      return NONE;
    }
    const render = (commit: string, args: readonly string[]) =>
      this.renderer
        .renderChart(commit, root, args, context.readBlob)
        .replace(SOURCE_HEADER, "");
    try {
      const identical = values.every(
        (args) => render(context.base, args) === render(context.head, args),
      );
      return identical ? new Set(entries.map((entry) => entry.path)) : NONE;
    } catch (error) {
      if (this.unrenderable(error)) {
        return NONE;
      }
      throw error;
    }
  }
}

function chartRoot(entries: readonly IdentityEntry[]): string | undefined {
  const roots = entries.map((entry) =>
    REGULAR.has(entry.beforeMode) && REGULAR.has(entry.afterMode)
      ? TEMPLATES.exec(entry.path)?.[1]
      : undefined,
  );
  const [first] = roots;
  return first !== undefined && roots.every((root) => root === first)
    ? first
    : undefined;
}

const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

const workload = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
  "--set",
  "ingress.host=auth.acme.kore.internal",
  "--set",
  "ingress.gatewayClassName=agentgateway",
];
const ownGateway = ["--set", "ingress.issuer=kore-local-ca"];
const sharedGateway = [
  "--set",
  "ingress.sharedGateway.name=kore-shared",
  "--set",
  "ingress.sharedGateway.namespace=kore-system",
  "--set",
  "ingress.sharedGateway.domain=acme.kore.internal",
];
export interface TaggedToggle {
  flag: string;
  args: readonly string[];
}

export const TAGGED_TOGGLES: readonly TaggedToggle[] = [
  {
    flag: "golden-path-signin",
    args: [
      "--set",
      "signin.enabled=true",
      "--set-string",
      "signin.issuerUri=https://keycloak.kore.internal/realms/platform",
    ],
  },
  {
    flag: "golden-path-safety-defaults",
    args: ["--set", "safetyDefaults=true"],
  },
  {
    flag: "autoscaling-defaults",
    args: ["--set", "autoscaling.enabled=true"],
  },
  {
    flag: "golden-path-service-identity",
    args: ["--set", "serviceIdentity=true"],
  },
];

const toggles = TAGGED_TOGGLES.flatMap(({ args }) => args);

const migration = [
  "--set",
  "migration.enabled=true",
  "--set",
  "features.app-delivery=true",
  "--set-json",
  `migration.command=${JSON.stringify(["node", "--experimental-strip-types", "src/migrate-main.ts"])}`,
  "--set",
  "migration.credentialSecret.name=auth-db-ddl",
  "--set",
  "migration.connectionSecret.name=auth-db-connection",
  "--set-json",
  'databases=[{"name":"auth-db","version":17,"size":"1Gi","retentionPolicy":"Retain"}]',
];

export const CHART_FIXTURES: ChartFixtures = new Map([
  [
    "infra/charts/golden-path-workload",
    [
      [...workload, ...ownGateway],
      [...workload, ...sharedGateway],
      [...workload, ...ownGateway, ...toggles],
      [...workload, ...sharedGateway, ...toggles],
      [...workload, ...ownGateway, ...migration],
    ],
  ],
]);
