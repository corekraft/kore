import type { Duplex } from "node:stream";
import {
  connect as connectTls,
  type ConnectionOptions,
  type TLSSocket,
} from "node:tls";

export interface Material {
  ca: string;
  cert: string;
  key: string;
}

function secure(options: ConnectionOptions): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket = connectTls(options);
    socket.once("secureConnect", () => resolve(socket));
    socket.on("error", reject);
    socket.once("close", () =>
      reject(new Error("the connection closed before the TLS handshake")),
    );
  });
}

export async function connectGateway(
  port: number,
  material: Material,
): Promise<TLSSocket> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await secure({
        host: "127.0.0.1",
        port,
        servername: "localhost",
        ca: material.ca,
        cert: material.cert,
        key: material.key,
      });
    } catch (error) {
      if (attempt === 60) {
        throw error;
      }
      await new Promise((done) => setTimeout(done, 1000));
    }
  }
}

function readHead(socket: Duplex): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = "";
    const onData = (chunk: Buffer) => {
      received += chunk.toString("latin1");
      const end = received.indexOf("\r\n\r\n");
      if (end !== -1) {
        socket.off("data", onData);
        resolve(received.slice(0, end));
      }
    };
    socket.on("data", onData);
    socket.on("error", reject);
    socket.on("close", () =>
      reject(new Error("the tunnel closed before its response head")),
    );
  });
}

export function exchange(socket: Duplex, text: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = "";
    socket.on("data", (chunk: Buffer) => {
      received += chunk.toString("latin1");
    });
    socket.on("end", () => resolve(received));
    socket.on("close", () => resolve(received));
    socket.on("error", reject);
    socket.write(text);
  });
}

export async function open(
  gatewaySocket: TLSSocket,
  authority: string,
): Promise<void> {
  gatewaySocket.write(
    `CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`,
  );
  const status = (await readHead(gatewaySocket)).split("\r\n")[0]!;
  if (!status.startsWith("HTTP/1.1 200")) {
    throw new Error(`the gateway answered ${status} to CONNECT ${authority}`);
  }
}

export function getRequest(host: string): string {
  return `GET / HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`;
}
