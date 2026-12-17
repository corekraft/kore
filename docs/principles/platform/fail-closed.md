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

A rule in its observe stage reports and does not refuse
([A change activates in stages, each on proof](change-activates-in-stages.md)).
A decision record names each other exception and its reason.

Part of the [Platform principles](README.md).
