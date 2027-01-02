export const KOTLIN_APPS = [
  "agent-runtime",
  "credential-provider",
  "flagger",
  "grants",
  "lanes",
  "session-mapper",
  "undercurrent",
] as const;

export type KotlinApp = (typeof KOTLIN_APPS)[number];

export type CiJob = { readonly kind: "kotlin"; readonly app: KotlinApp };

const FOLDER_OF: Record<KotlinApp, string> = {
  "agent-runtime": "apps/agent-runtime/",
  "credential-provider": "apps/credential-provider/",
  flagger: "apps/flagger/",
  grants: "apps/grants/",
  lanes: "apps/lanes/",
  "session-mapper": "images/keycloak/session-mapper/",
  undercurrent: "apps/undercurrent/",
};

const SHARED_READERS: ReadonlyArray<{
  readonly folder: string;
  readonly reader: KotlinApp;
}> = [
  { folder: "apps/grants/openapi/", reader: "agent-runtime" },
  {
    folder: "apps/grants/src/test/resources/worker-identity/",
    reader: "agent-runtime",
  },
  { folder: "apps/agent-runtime/openapi/", reader: "lanes" },
];

function ownerOf(path: string): KotlinApp | undefined {
  return KOTLIN_APPS.find((app) => path.startsWith(FOLDER_OF[app]));
}

function readersOf(path: string): KotlinApp[] {
  return SHARED_READERS.filter((shared) => path.startsWith(shared.folder)).map(
    (shared) => shared.reader,
  );
}

function kotlinJobsFor(apps: ReadonlySet<KotlinApp>): CiJob[] {
  return KOTLIN_APPS.filter((app) => apps.has(app)).map((app): CiJob => ({
    kind: "kotlin",
    app,
  }));
}

export function plan(changedPaths: readonly string[]): CiJob[] {
  if (changedPaths.length === 0) {
    return [];
  }
  const touched = new Set<KotlinApp>();
  for (const path of changedPaths) {
    const owner = ownerOf(path);
    if (owner === undefined) {
      return kotlinJobsFor(new Set(KOTLIN_APPS));
    }
    touched.add(owner);
    for (const reader of readersOf(path)) {
      touched.add(reader);
    }
  }
  return kotlinJobsFor(touched);
}
