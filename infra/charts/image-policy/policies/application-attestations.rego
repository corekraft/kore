package sigstore

import rego.v1

default attestationCompliant := false

attestationCompliant if {
	input.predicateType == "urn:kore:eval-result:v1"
	input.predicate.verdict == "pass"
}

attestationCompliant if {
	input.predicateType in {"urn:kore:flags-manifest:v1", "urn:kore:migration-plan:v1"}
	is_object(input.predicate)
}
