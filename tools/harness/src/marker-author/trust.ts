import { KNOWN_APP_LOGINS } from "./known-accounts.js";

export interface MarkerAuthor {
  readonly login: string;
  readonly type: string;
}

export interface AuthorTrust {
  readonly owner: string;
}

export interface Authored {
  readonly author?: MarkerAuthor | null | undefined;
}

export function trustedAuthor(
  author: MarkerAuthor | null | undefined,
  owner: string,
): boolean {
  if (author === null || author === undefined || author.login === "") {
    return false;
  }
  if (author.type === "User") {
    return author.login === owner;
  }
  if (author.type === "Bot") {
    return KNOWN_APP_LOGINS.includes(author.login);
  }
  return false;
}

export function isTrusted(
  item: Authored,
  trust: AuthorTrust | undefined,
): boolean {
  return trust === undefined || trustedAuthor(item.author, trust.owner);
}

export function trustedComments<T extends Authored>(
  comments: readonly T[],
  trust: AuthorTrust | undefined,
): readonly T[] {
  return comments.filter((comment) => isTrusted(comment, trust));
}
