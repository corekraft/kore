import { readFileSync } from "node:fs";
import { request } from "node:https";

type Fetch = typeof globalThis.fetch;

export const openbaoCaVariable = "KORE_OPENBAO_CA_FILE";

export function openbaoFetchFor(
  address: string,
  env: NodeJS.ProcessEnv,
): Fetch | undefined {
  if (!address.startsWith("https://")) {
    return undefined;
  }
  const caFile = env[openbaoCaVariable];
  if (!caFile) {
    throw new Error(
      `${openbaoCaVariable} is not set: the OpenBao address is https, so set it to the CA file that signs the OpenBao listener certificate, then run the snapshot again; nothing was read`,
    );
  }
  return trustingFetch(caFile);
}

export class OpenBaoCaFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpenBaoCaFileError";
  }
}

function readCaFile(caFile: string): string {
  try {
    return readFileSync(caFile, "utf8");
  } catch (error) {
    throw new OpenBaoCaFileError(
      `${openbaoCaVariable} names the CA file ${caFile}, which the job cannot read (${codeOf(error)}): mount a readable CA file of the OpenBao listener there, then run the snapshot again; the job stored nothing`,
    );
  }
}

function codeOf(error: unknown): string {
  return error instanceof Error && "code" in error
    ? String(error.code)
    : "no error code";
}

export function trustingFetch(caFile: string): Fetch {
  return (input, init) =>
    new Promise<Response>((resolve, reject) => {
      let ca: string;
      try {
        ca = readCaFile(caFile);
      } catch (error) {
        reject(error);
        return;
      }
      const headers = init?.headers as Record<string, string> | undefined;
      const req = request(
        new URL(input instanceof Request ? input.url : String(input)),
        {
          method: init?.method ?? "GET",
          headers,
          ca,
          rejectUnauthorized: true,
        },
        (response) => {
          const chunks: Buffer[] = [];
          const cut = (reason: string) =>
            reject(
              new Error(
                `OpenBao's answer was cut (${reason}), so nothing was read; check the network path to OpenBao and run the snapshot again`,
              ),
            );
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("error", (error) => cut(error.message));
          response.on("aborted", () => cut("the connection was aborted"));
          response.on("close", () => {
            if (!response.complete) {
              cut("the body ended before its end");
            }
          });
          response.on("end", () => {
            if (!response.complete) {
              cut("the body ended before its end");
              return;
            }
            const status = response.statusCode ?? 0;
            if (init?.redirect === "error" && status >= 300 && status < 400) {
              reject(
                new Error(
                  `OpenBao answered with a redirect (HTTP ${status}), which the job refuses so the token never follows it; nothing was read`,
                ),
              );
              return;
            }
            resolve(new Response(Buffer.concat(chunks), { status }));
          });
        },
      );
      req.on("error", reject);
      req.end(init?.body as string | undefined);
    });
}
