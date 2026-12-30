import { describe, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  closeBootstrapLogin,
  openBootstrapLogin,
  pauseBootstrapLogin,
} from "../security/index.js";
import { chainLogin } from "./openbao-local-chain-login.js";

vi.mock("../security/index.js", () => ({
  openBootstrapLogin: vi.fn(),
  pauseBootstrapLogin: vi.fn(),
  closeBootstrapLogin: vi.fn(),
}));

const repository = { name: "local" } as unknown as Repository;
const runner = {} as unknown as Runner;

describe("chainLogin", () => {
  test("gives the open as the result open, since the open has no result of its own", async () => {
    vi.mocked(openBootstrapLogin).mockResolvedValueOnce({
      happened: "open",
      message: "The account is created.",
    });

    const result = await chainLogin(repository, runner).open();

    expect(result).toEqual({
      result: "open",
      message: "The account is created.",
    });
  });

  test("gives the pause result paused", async () => {
    vi.mocked(pauseBootstrapLogin).mockResolvedValueOnce({
      happened: "pause",
      result: "paused",
      message: "The account is deleted.",
    });

    const result = await chainLogin(repository, runner).pause();

    expect(result).toEqual({
      result: "paused",
      message: "The account is deleted.",
    });
  });

  test("keeps the close result removed or not proved, with its message", async () => {
    vi.mocked(closeBootstrapLogin).mockResolvedValueOnce({
      happened: "close",
      result: "not proved",
      message: "The second login still works.",
    });

    const result = await chainLogin(repository, runner).close();

    expect(result).toEqual({
      result: "not proved",
      message: "The second login still works.",
    });
  });

  test("passes the repository and the runner to each bootstrap command", async () => {
    vi.mocked(closeBootstrapLogin).mockResolvedValueOnce({
      happened: "close",
      result: "removed",
      message: "removed",
    });

    await chainLogin(repository, runner).close();

    expect(closeBootstrapLogin).toHaveBeenLastCalledWith(repository, runner);
  });
});
