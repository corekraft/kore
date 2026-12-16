import type { MarkerAuthor } from "../marker-author/index.js";
import type { CommentRecord } from "./pr-authors.js";

const JUDGE_LOGIN = "kore-judge";

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const normalizeLogin = (login: string): string =>
  login.replace(/^app\//, "").replace(/\[bot\]$/, "");

export function accountOf(author: unknown): MarkerAuthor | undefined {
  if (!isRow(author)) {
    return undefined;
  }
  const login = author["login"];
  const type = author["type"];
  if (typeof login !== "string" || login === "") {
    return undefined;
  }
  return { login, type: typeof type === "string" ? type : "" };
}

export const isJudgeAuthor = (author: MarkerAuthor | undefined): boolean =>
  author !== undefined &&
  normalizeLogin(author.login) === JUDGE_LOGIN &&
  author.type === "Bot";

export const isOwnerAuthor = (
  author: MarkerAuthor | undefined,
  owner: string,
): boolean =>
  author !== undefined &&
  author.login !== "" &&
  normalizeLogin(author.login) === owner &&
  author.type === "User";

export const trusted = (
  author: MarkerAuthor | undefined,
  owner: string,
): boolean => isJudgeAuthor(author) || isOwnerAuthor(author, owner);

export const judgeProofPosted = (
  comments: readonly CommentRecord[],
  pr: number,
): boolean =>
  comments.some(
    (comment) =>
      isJudgeAuthor(comment.author) &&
      comment.body
        .split("\n")
        .some((line) => line.trim() === `Expand proof: #${pr}`),
  );
