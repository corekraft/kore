import { createSocket } from "node:dgram";
import { createServer } from "node:net";

export type HostProtocol = "tcp" | "udp";

function bindTcp(hostAddress: string, hostPort: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(
      { host: hostAddress, port: hostPort, exclusive: true },
      () => {
        server.close(() => resolve());
      },
    );
  });
}

function bindUdp(hostAddress: string, hostPort: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = createSocket("udp4");
    socket.once("error", (error) => {
      socket.close();
      reject(error);
    });
    socket.bind(
      { address: hostAddress, port: hostPort, exclusive: true },
      () => {
        socket.close(() => resolve());
      },
    );
  });
}

const addressInUse = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "EADDRINUSE";

export async function bindProbe(
  hostAddress: string,
  hostPort: number,
  protocol: HostProtocol = "tcp",
): Promise<boolean> {
  const endpoint = `${hostAddress}:${hostPort}${protocol === "udp" ? "/udp" : ""}`;
  try {
    await (protocol === "udp" ? bindUdp : bindTcp)(hostAddress, hostPort);
    return true;
  } catch (error) {
    if (addressInUse(error)) {
      return false;
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `cannot check host port ${endpoint}: ${reason}. Check that ${hostAddress} is a loopback address on this host and that this user may bind port ${hostPort}${protocol === "udp" ? "/udp" : ""}, or set "optional": true on that k3d.ports entry in the overlay.`,
      { cause: error },
    );
  }
}
