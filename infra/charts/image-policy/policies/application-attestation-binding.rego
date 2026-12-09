package sigstore

import rego.v1

required_predicates := [
	"urn:kore:eval-result:v1",
	"urn:kore:flags-manifest:v1",
	"urn:kore:migration-plan:v1",
]

default bindingCompliant := false

bound(predicate_type) if {
	some attestation in input.authorityMatches["platform-attestations"].attestations[predicate_type]
	attestation.issuer == record.issuer
	attestation.subject in record.subjects
	attestation.githubWorkflowRepo != ""
	concat("/", ["github.com", attestation.githubWorkflowRepo]) == record.repository
}

unbound if {
	some predicate_type in required_predicates
	not bound(predicate_type)
}

bindingCompliant if {
	not unbound
}
