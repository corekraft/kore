import type {} from "./types.js";

export interface SandboxGrant {
  name: string;
  host: string;
  port: number;
  header: string;
}

declare module "./types.js" {
  interface Repository {
    sandboxGrants?: readonly SandboxGrant[] | undefined;
  }
}
