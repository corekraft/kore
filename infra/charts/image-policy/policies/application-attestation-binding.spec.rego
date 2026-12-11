package sigstore

import rego.v1

bound_record := {
	"repository": "github.com/example-org/checkout",
	"issuer": "https://token.actions.githubusercontent.com",
	"subjects": ["https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.4.0"],
}

binding_subject := "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.4.0"

binding_issuer := "https://token.actions.githubusercontent.com"

binding_attestation(predicate_type, subject, issuer, repo) := {
	"id": "att",
	"subject": subject,
	"issuer": issuer,
	"githubWorkflowRepo": repo,
	"predicateType": predicate_type,
	"digest": "sha256:att",
}

binding_attested(subject, issuer, repo) := {"authorityMatches": {"platform-attestations": {"attestations": {
	"urn:kore:eval-result:v1": [binding_attestation("urn:kore:eval-result:v1", subject, issuer, repo)],
	"urn:kore:flags-manifest:v1": [binding_attestation("urn:kore:flags-manifest:v1", subject, issuer, repo)],
	"urn:kore:migration-plan:v1": [binding_attestation("urn:kore:migration-plan:v1", subject, issuer, repo)],
}}}}

test_admits_all_three_attestations_from_the_records_repository if {
	bindingCompliant with input as binding_attested(binding_subject, binding_issuer, "example-org/checkout")
		with record as bound_record
}

test_refuses_an_attestation_from_another_repository if {
	not bindingCompliant with input as {"authorityMatches": {"platform-attestations": {"attestations": {
		"urn:kore:eval-result:v1": [binding_attestation("urn:kore:eval-result:v1", binding_subject, binding_issuer, "example-org/checkout")],
		"urn:kore:flags-manifest:v1": [binding_attestation("urn:kore:flags-manifest:v1", binding_subject, binding_issuer, "example-org/payments")],
		"urn:kore:migration-plan:v1": [binding_attestation("urn:kore:migration-plan:v1", binding_subject, binding_issuer, "example-org/checkout")],
	}}}}
		with record as bound_record
}

test_refuses_a_repository_that_only_shares_the_records_prefix if {
	not bindingCompliant with input as binding_attested(binding_subject, binding_issuer, "example-org/checkout-fork")
		with record as bound_record
}

test_refuses_an_attestation_with_no_source_repository if {
	not bindingCompliant with input as binding_attested(binding_subject, binding_issuer, "")
		with record as bound_record
}

test_refuses_an_attestation_from_another_workflow_identity if {
	not bindingCompliant with input as binding_attested(
		"https://github.com/example-org/checkout/.github/workflows/build.yaml@refs/heads/main",
		binding_issuer,
		"example-org/checkout",
	)
		with record as bound_record
}

test_refuses_an_attestation_under_another_issuer if {
	not bindingCompliant with input as binding_attested(binding_subject, "https://accounts.google.com", "example-org/checkout")
		with record as bound_record
}

test_refuses_when_a_required_predicate_has_no_attestation if {
	not bindingCompliant with input as {"authorityMatches": {"platform-attestations": {"attestations": {
		"urn:kore:eval-result:v1": [binding_attestation("urn:kore:eval-result:v1", binding_subject, binding_issuer, "example-org/checkout")],
		"urn:kore:flags-manifest:v1": [binding_attestation("urn:kore:flags-manifest:v1", binding_subject, binding_issuer, "example-org/checkout")],
	}}}}
		with record as bound_record
}

test_refuses_attestations_that_came_through_the_signature_authority if {
	not bindingCompliant with input as {"authorityMatches": {"platform-workflow": {"signatures": [{
		"id": "sig",
		"subject": binding_subject,
		"issuer": binding_issuer,
		"githubWorkflowRepo": "example-org/checkout",
	}]}}}
		with record as bound_record
}

test_refuses_an_input_with_no_authority_match if {
	not bindingCompliant with input as {}
		with record as bound_record
}
