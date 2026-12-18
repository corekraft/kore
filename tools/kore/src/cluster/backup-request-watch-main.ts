export interface StopSource {
  once: (event: "SIGINT" | "SIGTERM", listener: () => void) => unknown;
}

export async function watchRequestsUntilStopped(
  _env: NodeJS.ProcessEnv,
  _source: StopSource,
): Promise<void> {}
