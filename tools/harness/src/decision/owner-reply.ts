export function authoredByOwner(login: string, owner: string): boolean {
  return login !== "" && login === owner;
}
