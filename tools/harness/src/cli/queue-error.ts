export class QueueError extends Error {}

export const short = (sha: string) => sha.slice(0, 7);

export function rerunOf(named: string | undefined): string {
  return named === undefined
    ? "harness queue merge"
    : `harness queue merge --repo ${named}`;
}

export function repoFlagOf(named: string | undefined): string {
  return named === undefined ? "" : ` --repo ${named}`;
}
