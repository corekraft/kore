export type Connection = "connected" | "blocked" | "error";

export interface PairObservation {
  baseline: Connection;
  denied: Connection;
  allowed: Connection;
  stranger?: Connection;
  deniedByPolicyAlone?: Connection;
}

export function pairEnforces(observation: PairObservation): boolean {
  return (
    observation.baseline === "connected" &&
    observation.denied === "blocked" &&
    observation.allowed === "connected" &&
    (observation.stranger === undefined || observation.stranger === "blocked")
  );
}
