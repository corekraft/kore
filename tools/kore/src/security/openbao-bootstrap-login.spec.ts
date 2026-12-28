import { describe, expect, test } from "vitest";
import {
  clusterWith,
  openBaoRepository,
} from "./openbao-bootstrap-login-fixtures.js";
import {
  closeBootstrapLogin,
  openBootstrapLogin,
  openBootstrapNotice,
  pauseBootstrapLogin,
} from "./openbao-bootstrap-login.js";

describe("the OpenBao bootstrap login commands, the good way", () => {
  test("the good way: open creates the account, close proves the removal, and the output says close", async () => {
    const { runner, state } = clusterWith();
    const repository = openBaoRepository("nonprod");

    const opened = await openBootstrapLogin(repository, runner);
    expect(opened.happened).toBe("open");
    expect(state.accountPresent).toBe(true);

    const closed = await closeBootstrapLogin(repository, runner);
    expect(closed.happened).toBe("close");
    expect(state.mountPresent).toBe(false);
    expect(state.accountPresent).toBe(false);
  });

  test("a failed apply, then a good second try: pause deletes the account and keeps the mount, open again, then close removes the mount", async () => {
    const { runner, state } = clusterWith();
    const repository = openBaoRepository("nonprod");
    await openBootstrapLogin(repository, runner);

    const paused = await pauseBootstrapLogin(repository, runner);
    expect(paused.happened).toBe("pause");
    expect(state.accountPresent).toBe(false);
    expect(state.mountPresent).toBe(true);

    expect((await openBootstrapLogin(repository, runner)).happened).toBe(
      "open",
    );
    expect((await closeBootstrapLogin(repository, runner)).happened).toBe(
      "close",
    );
    expect(state.mountPresent).toBe(false);
  });

  test("a kill between open and the apply: the notice names the setup as still open and names the commands, and nothing is removed", async () => {
    const { runner, state, run } = clusterWith();
    const repository = openBaoRepository("nonprod");
    await openBootstrapLogin(repository, runner);

    const notice = await openBootstrapNotice(repository, runner);

    expect(notice).toMatch(/still open/);
    expect(notice).toMatch(/kore openbao-bootstrap close/);
    expect(notice).toMatch(/kore openbao-bootstrap pause/);
    expect(state.mountPresent).toBe(true);
    expect(run.mock.calls.some(([, args]) => args.includes("exec"))).toBe(
      false,
    );
  });

  test("open twice: the second open says the account is already open and creates no second one", async () => {
    const { runner, run } = clusterWith();
    const repository = openBaoRepository("nonprod");
    await openBootstrapLogin(repository, runner);

    const again = await openBootstrapLogin(repository, runner);

    expect(again.happened).toBe("open");
    expect(again.message).toMatch(/already open/);
    expect(
      run.mock.calls.filter(
        ([, args]) =>
          args.includes("serviceaccount") && args.includes("create"),
      ),
    ).toHaveLength(1);
  });

  test("the notice says nothing when no account is open", async () => {
    const { runner } = clusterWith();

    const notice = await openBootstrapNotice(
      openBaoRepository("nonprod"),
      runner,
    );

    expect(notice).toBeUndefined();
  });
});
