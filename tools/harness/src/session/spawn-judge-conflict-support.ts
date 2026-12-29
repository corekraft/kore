import { vi } from "vitest";

export const HEAD = "abc1234def5678";
export const LEDGER = { ledger: true };
export const RERUN = "harness session spawn --role judge";

export interface Done {
  code: number;
  stdout: string;
  stderr: string;
}

export type Run = (
  command: string,
  args: string[],
  options: { cwd: string },
) => Promise<Done>;

export function deps(view: string, code = 0) {
  return {
    env: {} as Record<string, string | undefined>,
    root: vi.fn(() => Promise.resolve("/main")),
    runner: {
      run: vi.fn<Run>(() =>
        Promise.resolve({ code, stdout: view, stderr: "gh broke" }),
      ),
    },
    stderr: vi.fn<(text: string) => void>(),
    fs: {} as never,
    clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
    ids: {} as never,
  };
}

export function viewOf(mergeable: string, bodies: string[] = []): string {
  return JSON.stringify({
    headRefOid: HEAD,
    mergeable,
    comments: bodies.map((body) => ({ body })),
  });
}

export function postsOf(d: ReturnType<typeof deps>): unknown[][] {
  return d.runner.run.mock.calls.filter(
    ([, args]) => args[0] === "pr" && args[1] === "comment",
  );
}
