export interface RecordFacts {
  name: string;
  backend?: string;
  terminal?: string;
  starting?: boolean;
  closedAt?: string;
  result?: unknown;
  reportSeq?: number;
  worktree?: { path: string };
}

export interface Unsettled {
  name: string;
  terminal: string;
  reportSeq: number;
  worktree?: string;
}

export function unsettledOf(records: readonly RecordFacts[]): Unsettled[] {
  return records.flatMap((record) => {
    if (
      record.backend !== "hc" ||
      record.closedAt !== undefined ||
      record.result !== undefined ||
      record.starting === true ||
      record.terminal === undefined
    ) {
      return [];
    }
    return [
      {
        name: record.name,
        terminal: record.terminal,
        reportSeq: record.reportSeq ?? 0,
        ...(record.worktree === undefined
          ? {}
          : { worktree: record.worktree.path }),
      },
    ];
  });
}
