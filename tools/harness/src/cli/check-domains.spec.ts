import { describe, expect, it, vi } from "vitest";
import { checkDomains } from "./check-domains.js";

const fakes = vi.hoisted(() => ({
  secret: { scan: {} },
  ste: { check: {} },
}));

vi.mock("./secret-commands.js", () => ({ secretCommands: fakes.secret }));
vi.mock("./ste-commands.js", () => ({ steCommands: fakes.ste }));

describe("check domains", () => {
  it("maps the secret and ste domains to their own command tables", () => {
    expect(Object.keys(checkDomains)).toEqual(["secret", "ste"]);
    expect(checkDomains.secret).toBe(fakes.secret);
    expect(checkDomains.ste).toBe(fakes.ste);
  });
});
