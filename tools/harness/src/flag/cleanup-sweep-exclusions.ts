export interface CleanupExclusion {
  flag: string;
  title: string;
  url: string;
}

export const CLEANUP_EXCLUSIONS: readonly CleanupExclusion[] = [
  {
    flag: "orchestrator-tick",
    title: "Remove orchestrate tick and the orchestrator domain",
    url: "https://github.com/corekraft/kore/issues/2668",
  },
];
