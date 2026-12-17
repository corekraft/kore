import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeFile } from "node:fs/promises";
import { keycloakHostname, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { runHeadlessBrowser } from "./headless-browser.js";
import { KeycloakTestUsers } from "./keycloak-test-user.js";
import {
  backstageSignInTarget,
  checkSignIn,
  type SignInTarget,
} from "./signin-check.js";
import { signInProgram } from "./signin-program.js";

const { connect } = vi.hoisted(() => ({ connect: vi.fn() }));

vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn(async () => undefined),
  writeFile: vi.fn(async () => undefined),
}));
vi.mock("../config/index.js", () => ({
  gatewayEntryPort: 443,
  backstageHostname: vi.fn(() => "backstage.kore.internal"),
  keycloakHostname: vi.fn(() => "keycloak.platform.kore.internal"),
}));
vi.mock("./headless-browser.js", () => ({
  pinnedBrowserImage: "mcr.microsoft.com/playwright:pinned",
  runHeadlessBrowser: vi.fn(),
}));
vi.mock("./keycloak-test-user.js", () => ({
  KeycloakTestUsers: { connect },
  defaultRealm: "platform",
}));
vi.mock("./signin-program.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./signin-program.js")>()),
  signInProgram: vi.fn(() => "program"),
}));

const repository = {
  environment: { kubeContext: "k3d-kore-local" },
} as unknown as Repository;
const runner = {} as Runner;

const users = {
  create: vi.fn(async () => "u-42"),
  addToOperators: vi.fn(async () => undefined),
  remove: vi.fn(async () => undefined),
};

function browserSays(assertions: { name: string; ok: boolean }[]): void {
  vi.mocked(runHeadlessBrowser).mockResolvedValue({ assertions });
}

const bothHold = [
  { name: "signed-in call succeeds", ok: true },
  { name: "request with no sign-in is refused", ok: true },
];

beforeEach(() => {
  vi.clearAllMocks();
  connect.mockResolvedValue(users as unknown as KeycloakTestUsers);
  vi.mocked(signInProgram).mockReturnValue("program");
  browserSays(bothHold);
});

const passwordGiven = (): string =>
  vi.mocked(signInProgram).mock.calls[0]?.[0].password ?? "";

describe("checkSignIn", () => {
  it("fails and names the assertion when a request with no sign-in is not refused", async () => {
    browserSays([
      { name: "signed-in call succeeds", ok: true },
      { name: "request with no sign-in is refused", ok: false },
    ]);
    const result = await checkSignIn(repository, runner);
    expect(result.passed).toBe(false);
    expect(result.assertions.filter((a) => !a.ok).map((a) => a.name)).toEqual([
      "request with no sign-in is refused",
    ]);
  });

  it("passes only when every assertion holds", async () => {
    const result = await checkSignIn(repository, runner);
    expect(result.passed).toBe(true);
  });

  it("adds the test user to the operators group before the browser runs, and removes it after", async () => {
    await checkSignIn(repository, runner);
    expect(users.addToOperators).toHaveBeenCalledWith("u-42");
    expect(
      vi.mocked(users.addToOperators).mock.invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(runHeadlessBrowser).mock.invocationCallOrder[0] ?? 0,
    );
    expect(users.remove).toHaveBeenCalledWith("u-42");
  });

  it("removes the test user when the browser run fails, and rethrows the browser's error", async () => {
    vi.mocked(runHeadlessBrowser).mockRejectedValue(
      new Error("the sign-in redirect timed out"),
    );
    await expect(checkSignIn(repository, runner)).rejects.toThrow(
      "the sign-in redirect timed out",
    );
    expect(users.remove).toHaveBeenCalledWith("u-42");
  });

  it("keeps the original failure and names the user it could not remove", async () => {
    vi.mocked(runHeadlessBrowser).mockRejectedValue(
      new Error("the sign-in redirect timed out"),
    );
    users.remove.mockRejectedValueOnce(
      new Error("Keycloak refused to remove the test user u-42: HTTP 403"),
    );
    const failure = await checkSignIn(repository, runner).catch(
      (error: unknown) => error,
    );
    expect((failure as Error).message).toContain(
      "the sign-in redirect timed out",
    );
    expect((failure as Error).message).toContain("u-42");
    expect((failure as Error).message).toContain("HTTP 403");
  });

  it("never returns or throws the password it generated", async () => {
    const result = await checkSignIn(repository, runner);
    const password = passwordGiven();
    expect(password).not.toBe("");
    expect(JSON.stringify(result)).not.toContain(password);
  });

  it("streams the password to the browser as a redaction secret", async () => {
    await checkSignIn(repository, runner);
    expect(vi.mocked(runHeadlessBrowser).mock.calls[0]?.[1].secrets).toEqual([
      passwordGiven(),
    ]);
  });

  it("rejects a browser result that holds no assertion list", async () => {
    vi.mocked(runHeadlessBrowser).mockResolvedValue({ status: 200 });
    await expect(checkSignIn(repository, runner)).rejects.toThrow(
      "no assertions",
    );
  });
});

describe("checkSignIn hosts", () => {
  it("hands the browser program the Keycloak and Backstage hosts the platform-domain helpers derive, from the environment", async () => {
    await checkSignIn(repository, runner);
    expect(keycloakHostname).toHaveBeenCalledWith(repository.environment);
    expect(signInProgram).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "backstage.kore.internal",
        keycloakHost: "keycloak.platform.kore.internal",
      }),
    );
  });

  it("checks Backstage when no target is given, with no paths of its own so its browser program keeps its text", async () => {
    await checkSignIn(repository, runner);
    expect(signInProgram).toHaveBeenCalledWith(
      expect.objectContaining({ host: "backstage.kore.internal" }),
    );
    expect(vi.mocked(signInProgram).mock.calls[0]?.[0].paths).toBeUndefined();
    expect(connect).toHaveBeenCalledWith(repository, runner, "platform");
  });

  it("names Backstage's target from the environment, with the platform realm", () => {
    expect(backstageSignInTarget(repository)).toEqual({
      host: "backstage.kore.internal",
      realm: "platform",
    });
  });
});

const goldenPath: SignInTarget = {
  host: "golden-path-example.platform.kore.internal",
  realm: "golden",
  paths: {
    startPath: "/oauth2/authorization/golden-path",
    signedInCallPath: "/api/whoami",
    anonymousPath: "/api/whoami",
  },
};

describe("checkSignIn for a golden-path target", () => {
  it("hands the browser program the Service's host and paths, not Backstage's", async () => {
    await checkSignIn(repository, runner, goldenPath);
    expect(signInProgram).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "golden-path-example.platform.kore.internal",
        keycloakHost: "keycloak.platform.kore.internal",
        paths: goldenPath.paths,
      }),
    );
  });

  it("creates and removes the throwaway user in the target's realm", async () => {
    await checkSignIn(repository, runner, goldenPath);
    expect(connect).toHaveBeenCalledWith(repository, runner, "golden");
    expect(users.remove).toHaveBeenCalledWith("u-42");
  });

  it("passes only when both assertions hold, and fails by name when its request with no sign-in is not refused", async () => {
    browserSays([
      { name: "signed-in call succeeds", ok: true },
      { name: "request with no sign-in is refused", ok: false },
    ]);
    const result = await checkSignIn(repository, runner, goldenPath);
    expect(result.passed).toBe(false);
    expect(result.assertions.filter((a) => !a.ok).map((a) => a.name)).toEqual([
      "request with no sign-in is refused",
    ]);
  });

  it("removes the golden-path test user after a failed browser run, and rethrows its error", async () => {
    vi.mocked(runHeadlessBrowser).mockRejectedValue(
      new Error("the sign-in redirect timed out"),
    );
    await expect(checkSignIn(repository, runner, goldenPath)).rejects.toThrow(
      "the sign-in redirect timed out",
    );
    expect(users.remove).toHaveBeenCalledWith("u-42");
  });

  it("never puts the password it generated in the result", async () => {
    const result = await checkSignIn(repository, runner, goldenPath);
    expect(passwordGiven()).not.toBe("");
    expect(JSON.stringify(result)).not.toContain(passwordGiven());
  });
});

const shownPage = (text: string) => ({ text, screenshot: "iVBORw0KGgo=" });

function browserShows(text: string, assertions = bothHold): void {
  vi.mocked(runHeadlessBrowser).mockResolvedValue({
    assertions,
    page: shownPage(text),
  });
}

const catalogVisit = {
  path: "/catalog",
  expectedText: "Now: Undercurrent cockpit. Next: the verdict bar.",
  saveTo: "/work/signin-page",
};

const checkedPage = (visit: Partial<typeof catalogVisit> = {}) =>
  checkSignIn(repository, runner, {
    ...backstageSignInTarget(repository),
    page: { ...catalogVisit, ...visit },
  });

describe("checkSignIn for a page visit", () => {
  it("fails when the page does not show the expected text the caller gives", async () => {
    browserShows("Welcome to the catalog");
    const result = await checkedPage();
    expect(result.passed).toBe(false);
    expect(result.assertions.filter((a) => !a.ok).map((a) => a.name)).toEqual([
      "page shows the expected text",
    ]);
  });

  it("asks the browser program to wait for the expected text of the page it visits", async () => {
    browserShows(catalogVisit.expectedText);
    await checkedPage();
    expect(vi.mocked(signInProgram).mock.calls[0]?.[0].pageVisit).toEqual({
      path: catalogVisit.path,
      expectedText: catalogVisit.expectedText,
    });
  });

  it("saves the picture and the visible text, and reports the text as not shown, when the page never shows the expected text", async () => {
    browserShows("Welcome to the catalog");
    const result = await checkedPage();
    const saved = vi
      .mocked(writeFile)
      .mock.calls.map((call) => (typeof call[0] === "string" ? call[0] : ""));
    expect(saved.some((path) => path.endsWith("screenshot.png"))).toBe(true);
    expect(saved.some((path) => path.endsWith("visible-text.txt"))).toBe(true);
    expect(result.assertions).toContainEqual({
      name: "page shows the expected text",
      ok: false,
      path: catalogVisit.path,
    });
  });

  it("passes when the page shows the expected text and both sign-in assertions hold", async () => {
    browserShows(`Header\n${catalogVisit.expectedText}\nFooter`);
    expect((await checkedPage()).passed).toBe(true);
  });

  it("removes the test user when the page does not show the expected text", async () => {
    browserShows("Welcome to the catalog");
    await checkedPage();
    expect(users.remove).toHaveBeenCalledWith("u-42");
  });

  it("keeps the password out of the saved visible text", async () => {
    vi.mocked(runHeadlessBrowser).mockImplementation(async (_runner, run) => ({
      assertions: bothHold,
      page: shownPage(`${catalogVisit.expectedText} ${run.secrets?.[0]}`),
    }));
    await checkedPage();
    const saved = JSON.stringify(vi.mocked(writeFile).mock.calls);
    expect(passwordGiven()).not.toBe("");
    expect(saved).toContain(catalogVisit.expectedText);
    expect(saved).not.toContain(passwordGiven());
  });

  it("returns only the verdict and the assertions, never the page's text or screenshot", async () => {
    browserShows(catalogVisit.expectedText);
    const result = await checkedPage();
    expect(Object.keys(result).sort()).toEqual(["assertions", "passed"]);
    expect(JSON.stringify(result)).not.toContain(catalogVisit.expectedText);
  });

  it("gives two verdicts for one page, one for each expected text the caller gives", async () => {
    browserShows(catalogVisit.expectedText);
    const shown = await checkedPage();
    const notShown = await checkedPage({
      expectedText: "Welcome to the catalog",
    });
    expect(shown.passed).toBe(true);
    expect(notShown.passed).toBe(false);
  });
});
