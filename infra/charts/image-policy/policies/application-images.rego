package sigstore

import rego.v1


default record := {"repository": "", "issuer": "", "subjects": []}

default isCompliant := false

isCompliant if {
	some signature in input.authorityMatches["platform-workflow"].signatures
	signature.issuer == record.issuer
	signature.subject in record.subjects
	signature.githubWorkflowRepo != ""
	concat("/", ["github.com", signature.githubWorkflowRepo]) == record.repository
}
