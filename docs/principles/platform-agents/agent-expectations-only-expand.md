# Agent expectations only expand

Kore delivers an agent definition as safely as it delivers an app. A definition
is the text that a model runs: an agent, a skill, a job or a function. This
applies to each definition of Kore and of each app that Kore hosts.

- A definition has a version and a pin, like code. The pin includes its model
  and its tools.
- Each definition has evals: a set of expectations that the definition must
  obey. A passing eval run is the proof for each stage of its rollout
  ([A change activates in stages, each on proof](../platform/change-activates-in-stages.md)).
- A change can add an expectation. A change never makes an expectation weaker.
  A change removes an expectation only when the owner drops the rule that the
  expectation checks.
- When an eval fails, the definition changes to obey the expectation. The
  expectation does not change to fit the definition.
- A definition change merges only when the definition obeys each expectation.
  Kore records each eval run, so the run that proved a version is easy to find.

Part of the [Platform agent principles](README.md).
