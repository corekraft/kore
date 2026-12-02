import type { RunResult } from "../runtime/index.js";

export const runningK3dCluster = JSON.stringify([
  {
    name: "kore-local",
    serversCount: 1,
    serversRunning: 1,
    agentsCount: 0,
    agentsRunning: 0,
  },
]);

export const runningK3d = (): RunResult => ({
  stdout: runningK3dCluster,
  stderr: "",
  code: 0,
});

export const nodePortService = JSON.stringify({
  items: [
    {
      spec: { type: "NodePort", ports: [{ port: 8443, nodePort: 30443 }] },
      status: { loadBalancer: {} },
    },
  ],
});
