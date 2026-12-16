# Repeated friction improves the tooling

Friction is anything that makes Kore fail to just work for its user. A person
or an agent that develops Kore is also its user. Examples are a check that
fails for the same reason, a correction given again and a manual step.

When the same friction occurs more than once, treat it as something to improve
in the tooling. The improvement removes the cause or lets a tool find it
early.

A tool also holds what we learned:

- A lint rule holds a bias about how we work, and checks it on each change.
- A vulnerability scan holds the risk that we accept, and checks it on each
  change.

A bias that no tool can check stays in a principle or in a skill.

Part of the [Platform principles](README.md).
