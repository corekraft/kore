# Specs, plans and briefs are written in ASD-STE100

Before you issue a
spec, a plan or a brief, on any host, kore-agents included, run
`node skills/bin/harness.mjs ste check <file>` (or pipe it on stdin), fix
each finding and run it again until it passes
([Specs, plans and briefs are checked against ASD-STE100](../../decisions/0225-specs-plans-and-briefs-are-checked-against-asd-ste100.md)).
_Audited: `decision post brief` runs the same check._

Part of the [Changes principles](README.md).
