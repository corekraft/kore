package sigstore

import rego.v1

eval_result := "urn:kore:eval-result:v1"

flags_manifest := "urn:kore:flags-manifest:v1"

migration_plan := "urn:kore:migration-plan:v1"

test_admits_an_eval_result_that_passed if {
	attestationCompliant with input as {"predicateType": eval_result, "predicate": {"verdict": "pass"}}
}

test_refuses_an_eval_result_that_failed if {
	not attestationCompliant with input as {"predicateType": eval_result, "predicate": {"verdict": "fail"}}
}

test_refuses_an_eval_result_with_no_verdict if {
	not attestationCompliant with input as {"predicateType": eval_result, "predicate": {}}
}

test_admits_a_flags_manifest_with_a_predicate if {
	attestationCompliant with input as {"predicateType": flags_manifest, "predicate": {"flags": []}}
}

test_admits_a_migration_plan_with_a_predicate if {
	attestationCompliant with input as {"predicateType": migration_plan, "predicate": {"migrations": []}}
}

test_refuses_a_flags_manifest_with_no_predicate if {
	not attestationCompliant with input as {"predicateType": flags_manifest}
}

test_refuses_a_predicate_of_another_type if {
	not attestationCompliant with input as {"predicateType": "https://spdx.dev/Document", "predicate": {"verdict": "pass"}}
}

test_refuses_when_no_attestation_is_present if {
	not attestationCompliant with input as {}
}
