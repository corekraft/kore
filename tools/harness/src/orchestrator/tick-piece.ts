import type { Launch } from "./idea-run.js";
import { pieceBrief } from "./judgment-briefs.js";
import type { WorkPiece } from "./judgment-check.js";
import { sessionNameError } from "../session/index.js";

export type PieceNext =
  | { step: "start"; piece: WorkPiece; name: string }
  | { step: "blocked"; name: string }
  | { step: "pass" };

export function pieceName(idea: string, piece: string): string {
  return `idea-${idea}-piece-${piece}`;
}

export function pieceLaunch(
  idea: string,
  issue: number,
  piece: WorkPiece,
  name: string,
): Launch {
  return {
    role: piece.role,
    name,
    issue,
    brief: pieceBrief(idea, issue, piece),
    ...(piece.role === "writer" ? { worktree: true as const } : {}),
  };
}

export function pieceNameProblem(
  idea: string,
  work: readonly WorkPiece[],
): string | undefined {
  for (const piece of work) {
    const problem = sessionNameError(pieceName(idea, piece.name));
    if (problem !== undefined) {
      return problem;
    }
  }
  return undefined;
}

export function nextPiece(
  idea: string,
  work: readonly WorkPiece[],
  panes: readonly { name: string; state: string }[],
): PieceNext {
  const state = new Map(panes.map((pane) => [pane.name, pane.state]));
  const named = work.map((piece) => ({
    piece,
    name: pieceName(idea, piece.name),
  }));
  const blocked = named.find(({ name }) => state.get(name) === "blocked");
  if (blocked !== undefined) {
    return { step: "blocked", name: blocked.name };
  }
  const unclosed = named.some(({ name }) => {
    const current = state.get(name);
    return current !== undefined && current !== "closed";
  });
  if (unclosed) {
    return { step: "pass" };
  }
  const next = named.find(
    ({ piece, name }) =>
      !state.has(name) &&
      piece.after.every((after) => state.has(pieceName(idea, after))),
  );
  return next === undefined
    ? { step: "pass" }
    : { step: "start", piece: next.piece, name: next.name };
}
