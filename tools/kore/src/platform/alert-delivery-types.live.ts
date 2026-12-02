import type { ClusterApi } from "./alert-delivery-api.live.js";
import type { InboxReader } from "./alert-delivery-inbox.live.js";

export type Stage =
  "rule not loaded" | "alert not forwarded" | "contact point failed";

export interface DeliveryOptions {
  service: string;
  namespace: string;
  contactPoint: string;
  alertSeconds: number;
  deliverySeconds: number;
  pollSeconds: number;
}

export type InboxCheck =
  { kind: "read"; reader: InboxReader } | { kind: "skipped"; reason: string };

export interface DeliveryDeps {
  api: ClusterApi;
  inbox: InboxCheck;
  now(): number;
  sleep(ms: number): Promise<void>;
}

export interface DeliveryReport {
  service: string;
  contactPoint: string;
  status: "delivered" | "failed" | "not confirmed";
  stage?: Stage;
  detail: string;
  rule: "not loaded" | "loaded" | "firing";
  inbox: string;
  calls: string[];
}
