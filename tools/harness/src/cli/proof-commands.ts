// The proof domain's commands: `rehearse` proves a flag at its head commit (plan 18, Step 7), and `slots` orders the rehearsed flags for a kore-vps bring-up (plan 18, Step 3; ADR 0194).
import { proofRehearseCommand } from "./proof-rehearse-command.js";
import { proofSlotsCommand } from "./proof-slots-command.js";

export const proofCommands = {
  rehearse: proofRehearseCommand,
  slots: proofSlotsCommand,
};
