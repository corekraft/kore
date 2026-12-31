import { expectTypeOf, test } from "vitest";
import type { SandboxGrant } from "./sandbox-grant.js";
import type { Repository } from "./types.js";

test("a sandbox grant names its host, Service port, pod port, fixed address and header", () => {
  expectTypeOf<SandboxGrant>().toEqualTypeOf<{
    name: string;
    host: string;
    port: number;
    podPort: number;
    address: string;
    header: string;
  }>();
});

test("a repository optionally holds the sandbox grants loaded for its environment", () => {
  expectTypeOf<Repository["sandboxGrants"]>().toEqualTypeOf<
    readonly SandboxGrant[] | undefined
  >();
});
