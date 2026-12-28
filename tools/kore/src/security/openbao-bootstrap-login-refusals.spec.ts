import { describe, expect, test } from "vitest";
import {
  clusterWith,
  openBaoRepository,
  removalRuns,
} from "./openbao-bootstrap-login-fixtures.js";
import {
  closeBootstrapLogin,
  openBootstrapLogin,
  pauseBootstrapLogin,
} from "./openbao-bootstrap-login.js";

describe("the OpenBao bootstrap login commands, refusals", () => {
  test("close refuses while a role is missing: it removes nothing, pauses, and names the missing role", async () => {
    const { runner, state, run } = clusterWith({ ordinaryOk: false });
    const repository = openBaoRepository("nonprod");
    await openBootstrapLogin(repository, runner);

    const outcome = await closeBootstrapLogin(repository, runner);

    expect(outcome.happened).toBe("pause");
    expect(outcome.result).toBe("paused");
    expect(outcome.message).toMatch(/kore-credential-provider/);
    expect(removalRuns(run)).toBe(0);
    expect(state.mountPresent).toBe(true);
    expect(state.accountPresent).toBe(false);
  });

  test("open, good apply, pause, close: the mount is off, because close makes the account for its run", async () => {
    const { runner, state } = clusterWith();
    const repository = openBaoRepository("nonprod");
    await openBootstrapLogin(repository, runner);
    await pauseBootstrapLogin(repository, runner);

    const closed = await closeBootstrapLogin(repository, runner);
    expect(closed.result).toBe("removed");
    expect(state.mountPresent).toBe(false);
    expect(state.accountPresent).toBe(false);
  });

  test("a role is missing and close pauses; repaired, the next close removes the mount", async () => {
    const { runner, state } = clusterWith({ ordinaryOk: false });
    const repository = openBaoRepository("nonprod");
    await openBootstrapLogin(repository, runner);
    expect((await closeBootstrapLogin(repository, runner)).result).toBe(
      "paused",
    );

    state.ordinaryOk = true;
    const closed = await closeBootstrapLogin(repository, runner);

    expect(closed.result).toBe("removed");
    expect(state.mountPresent).toBe(false);
  });

  test("close two times: the second close creates its account, the login gets 403, and the result is not proved", async () => {
    const { runner, state, run } = clusterWith();
    const repository = openBaoRepository("nonprod");
    await openBootstrapLogin(repository, runner);
    await closeBootstrapLogin(repository, runner);

    const again = await closeBootstrapLogin(repository, runner);

    expect(again.happened).toBe("close");
    expect(again.result).toBe("not proved");
    expect(again.message).toMatch(/cannot tell which/);
    expect(removalRuns(run)).toBe(2);
    expect(state.mountPresent).toBe(false);
    expect(state.accountPresent).toBe(false);
  });
});

describe("the OpenBao bootstrap login refusals, guards and texts", () => {
  test("open refuses kore-prod before any command runs", async () => {
    const { runner, run } = clusterWith();

    await expect(
      openBootstrapLogin(openBaoRepository("prod"), runner),
    ).rejects.toThrow(/kore-prod/);
    expect(run).not.toHaveBeenCalled();
  });

  test("close refuses kore-prod before any command runs", async () => {
    const { runner, run } = clusterWith();

    await expect(
      closeBootstrapLogin(openBaoRepository("prod"), runner),
    ).rejects.toThrow(/kore-prod/);
    expect(run).not.toHaveBeenCalled();
  });

  test("close after 8 hours is not proved, and says the setup works, the mount stays with no right, the recovery shares remove it, and nothing is installed again", async () => {
    const { runner, state } = clusterWith({
      accountPresent: true,
      policyEnded: true,
    });

    const outcome = await closeBootstrapLogin(
      openBaoRepository("nonprod"),
      runner,
    );

    expect(outcome.happened).toBe("close");
    expect(outcome.result).toBe("not proved");
    expect(outcome.message).toMatch(/8 hours/);
    expect(outcome.message).toMatch(/The setup works/);
    expect(outcome.message).toMatch(/recovery shares/);
    expect(outcome.message).toMatch(/Do not install again/);
    expect(outcome.message).not.toMatch(/new install/);
    expect(state.mountPresent).toBe(true);
  });

  test("the exec throws: close is not proved with the cause, and no account stays", async () => {
    const { runner, state } = clusterWith({ execFails: true });

    const outcome = await closeBootstrapLogin(
      openBaoRepository("nonprod"),
      runner,
    );

    expect(outcome.result).toBe("not proved");
    expect(outcome.message).toMatch(/pod does not exist/);
    expect(state.accountPresent).toBe(false);
  });

  test("the ordinary login throws after the login gets 403: close is not proved, and no account stays", async () => {
    const { runner, state } = clusterWith({
      mountPresent: false,
      ordinaryFailsAfter: 1,
    });

    const outcome = await closeBootstrapLogin(
      openBaoRepository("nonprod"),
      runner,
    );

    expect(outcome.result).toBe("not proved");
    expect(outcome.message).toMatch(/ordinary login/);
    expect(state.accountPresent).toBe(false);
  });

  test("the commands do nothing while the flag openbao is off, and name the activation command", async () => {
    const { runner, run } = clusterWith();

    await expect(
      openBootstrapLogin(
        openBaoRepository("nonprod", { openbao: false }),
        runner,
      ),
    ).rejects.toThrow(/harness flag activate openbao --environment nonprod/);
    expect(run).not.toHaveBeenCalled();
  });
});
