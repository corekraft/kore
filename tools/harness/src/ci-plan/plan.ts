export const KOTLIN_APPS = [
  "agent-runtime",
  "credential-provider",
  "flagger",
  "grants",
  "lanes",
  "undercurrent",
] as const;

export type KotlinApp = (typeof KOTLIN_APPS)[number];

export type CiJob = { readonly kind: "kotlin"; readonly app: KotlinApp };

function kotlinAppOf(path: string): KotlinApp | undefined {
  return KOTLIN_APPS.find((app) => path.startsWith(`apps/${app}/`));
}

function kotlinJobsFor(apps: readonly KotlinApp[]): CiJob[] {
  return KOTLIN_APPS.filter((app) => apps.includes(app)).map((app): CiJob => ({
    kind: "kotlin",
    app,
  }));
}

export function plan(changedPaths: readonly string[]): CiJob[] {
  if (changedPaths.length === 0) {
    return [];
  }
  const touched: KotlinApp[] = [];
  for (const path of changedPaths) {
    const app = kotlinAppOf(path);
    if (app === undefined) {
      return kotlinJobsFor(KOTLIN_APPS);
    }
    touched.push(app);
  }
  return kotlinJobsFor(touched);
}
