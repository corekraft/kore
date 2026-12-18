export interface ApiResponseShape {
  status: number;
  body: string;
}

export interface ServedRequest {
  request: string;
  phase: string;
  message: string;
}

export interface ServeOptions {
  request: unknown;
  start: unknown;
}

export function expectOk(
  response: ApiResponseShape,
  _action: string,
): ApiResponseShape {
  return response;
}

export async function serveBackupRequests(
  _options: ServeOptions,
): Promise<{ served: ServedRequest[] }> {
  return { served: [] };
}
