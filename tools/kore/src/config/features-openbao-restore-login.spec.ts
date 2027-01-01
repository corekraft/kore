import { expect, test } from "vitest";
import { featureEnabled, openbaoRestoreLoginFlag } from "./features.js";
import { fakeEnvironment } from "./config-support.js";

test("the OpenBao restore login flag is named openbao-restore-login and is off while an overlay omits it", () => {
  expect(openbaoRestoreLoginFlag).toBe("openbao-restore-login");
  expect(featureEnabled(fakeEnvironment({}), openbaoRestoreLoginFlag)).toBe(
    false,
  );
  expect(
    featureEnabled(
      fakeEnvironment({ features: { [openbaoRestoreLoginFlag]: true } }),
      openbaoRestoreLoginFlag,
    ),
  ).toBe(true);
});
