export type SecretRoute = {
  suborg: string;
  service: string;
  name: string;
};
export type WriteRoute = { kind: "write" } & SecretRoute;
export type DeleteRoute = { kind: "delete" } & SecretRoute;
export type Route = WriteRoute | DeleteRoute | { kind: "list"; suborg: string };

const secretPath = /^\/v1\/suborgs\/([^/]+)\/secrets\/([^/]+)\/([^/]+)$/;
const listPath = /^\/v1\/suborgs\/([^/]+)\/secrets$/;

export function matchRoute(request: {
  method: string;
  path: string;
}): Route | undefined {
  const secret = secretPath.exec(request.path);
  if (secret && request.method === "PUT") {
    return {
      kind: "write",
      suborg: secret[1]!,
      service: secret[2]!,
      name: secret[3]!,
    };
  }
  if (secret && request.method === "DELETE") {
    return {
      kind: "delete",
      suborg: secret[1]!,
      service: secret[2]!,
      name: secret[3]!,
    };
  }
  const list = listPath.exec(request.path);
  return request.method === "GET" && list
    ? { kind: "list", suborg: list[1]! }
    : undefined;
}
