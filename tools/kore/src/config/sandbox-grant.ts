import type {} from "./types.js";

export interface SandboxGrant {
  name: string;
  host: string;
  port: number;
  podPort: number;
  address: string;
  header: string;
}

declare module "./types.js" {
  interface Repository {
    sandboxGrants?: readonly SandboxGrant[] | undefined;
  }
  interface Environment {
    sandboxGrantAddresses?: Record<string, string>;
  }
}
