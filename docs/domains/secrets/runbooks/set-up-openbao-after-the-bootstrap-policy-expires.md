---
summary: Set up OpenBao on kore-nonprod when its bootstrap policy has expired before the setup wrote the stacks, with the recovery shares made before the first value and an owner decision when the store holds data.
last-verified: 2026-12-28
---

# Runbook: set up OpenBao on kore-nonprod after the bootstrap policy has expired

The bootstrap policy ends 8 hours after self-initialization. The mount stays after its policy ends, so this runbook covers the policy's end only, and it does not remove the mount.

Two rules hold for every run:

1. Make the recovery shares before the first value goes into the store.
2. If the store holds data and no recovery shares exist, stop and ask the owner. Only the owner can permit the removal of stored data.

The recovery shares come from the owner's sitting. The owner creates them in their own terminal, and each share prints once. The recovery kit ([OpenBao recovery shares, row 4](../../../operations/recovery-kit.md)) holds where each share is kept.

## Steps

1. Check whether the recovery shares exist. Done when the owner confirms that row 4 of the recovery kit records five shares. If they exist, go to step 4.
2. If no shares exist, check whether the store holds data. No repository command shows this, so the owner checks it with OpenBao. If the store holds data, stop and ask the owner, as rule 2 says.
3. If no shares exist and the store is empty, the owner runs `bao operator rotate-keys -init -target=recovery` in the owner's terminal, as [the vps host README](../../../../infra/hosts/vps/README.md) describes. Done when the command prints five shares and the owner has moved each one into the recovery kit. No repository command resets the store. Ask your lead before any reset.
4. Continue with the setup of the stacks. Done when the setup of the stacks finishes without a refusal.
