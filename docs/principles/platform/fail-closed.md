# Fail closed

When Kore cannot prove that an action is safe, it refuses the action and names
the cause. Proof that is missing, out of date or unreadable counts as no proof.

- **A change.** Kore refuses the change, and the apps that run continue to serve
  their users.
- **A request.** Kore refuses that request only.
- **A feature.** The feature stays off for a user when Kore cannot read its
  activation state.
- **An app at startup.** Kore admits the app only after each platform
  prerequisite proves that it is ready.

A rule in its observe stage reports each action that it would refuse, and it
refuses nothing because of what it finds
([A change activates in stages, each on proof](change-activates-in-stages.md)).
During a Gatekeeper outage, a refusal that a gate makes for the whole namespace
belongs to the gate, as in the outage refusal of
[Application admission fails closed during a Gatekeeper outage](../../domains/policy/decisions/0300-application-admission-fails-closed-during-a-gatekeeper-outage.md).
A decision record names each other exception and its reason.

Part of the [Platform principles](README.md).
