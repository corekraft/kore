import { describe, expect, test, vi } from "vitest";
import {
  reconcileKeptWrites,
  runChainWayBack,
  type KeptRecord,
  type KeptWritten,
} from "./openbao-local-chain-way-back.js";
import {
  deps,
  kept,
  made,
  portWith,
  recordWith,
  standing,
} from "./openbao-local-chain-way-back.fixtures.js";

describe("runChainWayBack: the kept list of written paths", () => {
  const acme = "kore-workers/acme/made-up-payments";

  test("keeps the list bound to the uid of the openbao namespace that stays, with the paths the run wrote", async () => {
    const record = recordWith(
      {
        "kore-credential-provider": made("uid-credential"),
        openbao: kept("uid-openbao"),
      },
      [acme],
    );

    const code = await runChainWayBack(deps(portWith(standing), record));

    expect(code).toBe(0);
    expect(record.startAgain).toHaveBeenCalledWith({
      namespaceUid: "uid-openbao",
      paths: [acme],
    });
  });

  test("keeps the list too when nothing is removed", async () => {
    const record = recordWith({ openbao: kept("uid-openbao") }, [acme]);

    await runChainWayBack(deps(portWith(standing), record));

    expect(record.startAgain).toHaveBeenCalledWith({
      namespaceUid: "uid-openbao",
      paths: [acme],
    });
  });

  test("keeps the union of the kept paths and the new paths across two way backs in a row", async () => {
    const bee = "kore-workers/globex/made-up-payments";
    const record = recordWith({ openbao: kept("uid-openbao") }, [bee], {
      namespaceUid: "uid-openbao",
      paths: [acme],
    });

    await runChainWayBack(deps(portWith(standing), record));
    await runChainWayBack(deps(portWith(standing), record));

    expect(record.startAgain).toHaveBeenCalledTimes(2);
    expect(record.startAgain).toHaveBeenLastCalledWith({
      namespaceUid: "uid-openbao",
      paths: [bee, acme],
    });
  });

  test("keeps no list when another run replaced the openbao namespace", async () => {
    const record = recordWith({ openbao: kept("uid-replaced") }, [acme]);

    await runChainWayBack(deps(portWith(standing), record));

    expect(record.startAgain).toHaveBeenCalledWith(undefined);
  });

  test("gives an empty list when the openbao namespace is gone after the way back", async () => {
    const port = portWith({ "kore-credential-provider": "uid-credential" });
    const record = recordWith(
      {
        "kore-credential-provider": made("uid-credential"),
        openbao: made("uid-openbao"),
      },
      [acme],
    );

    await runChainWayBack(deps(port, record));

    expect(record.startAgain).toHaveBeenCalledWith(undefined);
  });
});

describe("reconcileKeptWrites: the list against the live namespace", () => {
  const list: KeptWritten = {
    namespaceUid: "uid-openbao",
    paths: ["kore-workers/acme/made-up-payments"],
  };

  function keptRecord(initial: KeptWritten | undefined): KeptRecord & {
    dropKept: ReturnType<typeof vi.fn>;
  } {
    let listed = initial;
    return {
      keptWritten: () => listed,
      dropKept: vi.fn(async () => {
        listed = undefined;
      }),
    };
  }

  test("keeps the list when the openbao namespace still has the uid it is bound to", async () => {
    const record = keptRecord(list);
    const print = vi.fn();

    await reconcileKeptWrites(
      { uidOf: async () => "uid-openbao" },
      record,
      print,
    );

    expect(record.dropKept).not.toHaveBeenCalled();
    expect(print).not.toHaveBeenCalled();
  });

  test("drops the list, and says so, when the openbao namespace has another uid", async () => {
    const record = keptRecord(list);
    const print = vi.fn();

    await reconcileKeptWrites(
      { uidOf: async () => "uid-other" },
      record,
      print,
    );

    expect(record.dropKept).toHaveBeenCalledTimes(1);
    expect(print).toHaveBeenCalledWith(
      expect.stringContaining("The kept list of written paths is dropped"),
    );
  });

  test("drops the list when no openbao namespace stands", async () => {
    const record = keptRecord(list);

    await reconcileKeptWrites(
      { uidOf: async () => undefined },
      record,
      vi.fn(),
    );

    expect(record.dropKept).toHaveBeenCalledTimes(1);
  });

  test("looks at no namespace when no list stands", async () => {
    const uidOf = vi.fn(async () => "uid-openbao");

    await reconcileKeptWrites({ uidOf }, keptRecord(undefined), vi.fn());

    expect(uidOf).not.toHaveBeenCalled();
  });
});
