import { NotBuiltError, databaseBackupsFlag } from "./backup-records.js";

export type GateName = "destroy" | "rollout" | "recover";

const gates: Record<GateName, { subject: string; ticket: number }> = {
  destroy: { subject: "kore platform destroy", ticket: 1654 },
  rollout: {
    subject: "the platform rollout gate for a database or OpenBao change",
    ticket: 1655,
  },
  recover: { subject: "kore platform up --recover", ticket: 1662 },
};

export function refuseGate(gate: GateName): never {
  const { subject, ticket } = gates[gate];
  throw new NotBuiltError(subject, databaseBackupsFlag, ticket);
}
