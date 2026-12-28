import { readFile } from "node:fs/promises";
import { request, type RequestOptions } from "node:https";
import type { GrantHttp, JsonReply } from "./login-device-grant.js";

export interface ServiceTarget {
  service: string;
  address: string;
  ca: string;
}

export interface ServiceReply {
  status: number;
  body: unknown;
}

export interface ServiceHttp {
  post(
    route: string,
    headers: Record<string, string>,
    body: string,
  ): Promise<ServiceReply>;
}

function parsedUrl(text: string): URL | undefined {
  try {
    return new URL(text);
  } catch {
    return undefined;
  }
}

function serviceUrl(service: string): URL {
  const url = parsedUrl(service);
  if (url?.protocol === "https:" && url.hostname !== "") {
    return url;
  }
  throw new Error(
    `This command cannot use ${service}. Send --service https://<host>[:<port>].`,
  );
}

function addressParts(address: string): { host: string; port: number } {
  const colon = address.lastIndexOf(":");
  const host = address.slice(0, Math.max(colon, 0));
  const port = address.slice(colon + 1);
  if (colon <= 0 || !/^\d+$/.test(port) || Number(port) > 65535) {
    throw new Error(
      `This command cannot use the address ${address}. Send --address <host>:<port>.`,
    );
  }
  return { host, port: Number(port) };
}

export function serviceRequestOptions(
  target: ServiceTarget,
  pem: string,
  route: string,
  headers: Record<string, string>,
): RequestOptions {
  const url = serviceUrl(target.service);
  const { host, port } = addressParts(target.address);
  return {
    host,
    port,
    servername: url.hostname,
    ca: pem,
    method: "POST",
    path: `${url.pathname.replace(/\/$/, "")}${route}`,
    headers,
  };
}

async function readCa(path: string): Promise<string> {
  try {
    return await readFile(path, "utf8");
  } catch (failure) {
    const cause = failure instanceof Error ? failure.message : String(failure);
    throw new Error(
      `Cannot read the CA file ${path}: ${cause}. Give --ca the PEM file of the authority of the service.`,
    );
  }
}

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export async function liveServiceHttp(
  target: ServiceTarget,
): Promise<ServiceHttp> {
  const pem = await readCa(target.ca);
  return {
    post: (route, headers, body) =>
      new Promise<ServiceReply>((resolve, reject) => {
        const options = serviceRequestOptions(target, pem, route, {
          ...headers,
          "content-length": String(Buffer.byteLength(body)),
        });
        const call = request(options, (answer) => {
          const chunks: Buffer[] = [];
          answer.on("data", (chunk: Buffer) => chunks.push(chunk));
          answer.on("end", () =>
            resolve({
              status: answer.statusCode ?? 0,
              body: jsonOf(Buffer.concat(chunks).toString("utf8")),
            }),
          );
        });
        call.on("error", (failure) =>
          reject(
            new Error(
              `No checked connection to ${target.service} at ${target.address}: ${failure.message}. Check --service, the port-forward and the CA file, then run the command again.`,
            ),
          ),
        );
        call.end(body);
      }),
  };
}

async function jsonReply(url: string, init: RequestInit): Promise<JsonReply> {
  try {
    const response = await fetch(url, init);
    return {
      status: response.status,
      body: await response.json().catch(() => null),
    };
  } catch (failure) {
    const cause = failure instanceof Error ? failure.message : String(failure);
    throw new Error(
      `Could not reach ${url}: ${cause}. Check --issuer and the network, then run the command again.`,
    );
  }
}

export function liveIssuerHttp(): GrantHttp {
  return {
    get: (url) => jsonReply(url, { headers: { accept: "application/json" } }),
    postForm: (url, form) =>
      jsonReply(url, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams(form),
      }),
  };
}
