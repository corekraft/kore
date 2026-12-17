package koresigninuserguard

params := {"realm": "platform", "providerConfig": "keycloak", "usernamePrefix": "kore-signin-test-"}

base_object := {
	"metadata": {"name": "signin-check-proof", "namespace": "kore-signin-test"},
	"spec": {
		"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"},
		"providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"},
	},
}

user(obj, operation) := {
	"review": {
		"kind": {"group": "user.keycloak.m.crossplane.io", "kind": "User"},
		"operation": operation,
		"object": obj,
	},
	"parameters": params,
}

memberships(obj) := {
	"review": {
		"kind": {"group": "group.keycloak.m.crossplane.io", "kind": "Memberships"},
		"operation": "CREATE",
		"object": obj,
	},
	"parameters": params,
}

test_allows_the_base_user_on_create {
	count(violation) == 0 with input as user(base_object, "CREATE")
}

test_refuses_a_user_in_another_realm {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "master", "username": "kore-signin-test-proof"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_that_names_no_realm {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"username": "kore-signin-test-proof"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_that_sets_a_realm_id_reference {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "realmIdRef": {"name": "platform"}, "username": "kore-signin-test-proof"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_that_sets_import_in_for_provider {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof", "import": true}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_that_sets_import_in_init_provider {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"}, "initProvider": {"import": true}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_with_no_username {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_whose_username_lacks_the_test_prefix {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "username": "admin"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_whose_init_provider_sets_a_realm_id {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"}, "initProvider": {"realmId": "master"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_whose_init_provider_sets_a_realm_id_reference {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"}, "initProvider": {"realmIdRef": {"name": "master"}}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_whose_init_provider_sets_a_username {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"}, "initProvider": {"username": "admin"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_an_external_name_annotation_on_create {
	count(violation) == 1 with input as user({"metadata": {"name": "u", "annotations": {"crossplane.io/external-name": "existing-user-id"}}, "spec": {"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_allows_the_provider_to_write_its_external_name_on_update {
	count(violation) == 0 with input as user({"metadata": {"name": "u", "annotations": {"crossplane.io/external-name": "3fe26553-3a8b"}}, "spec": {"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "UPDATE")
}

test_refuses_a_management_policy_other_than_the_default {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"}, "managementPolicies": ["Observe"], "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_provider_config_other_than_the_chart_one {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "other"}}}, "CREATE")
}

test_refuses_any_memberships_even_in_a_non_admin_group {
	count(violation) == 1 with input as memberships({"metadata": {"name": "m"}, "spec": {"forProvider": {"groupIdRef": {"name": "analysts"}}}})
}

test_refuses_a_membership_in_an_admin_group {
	count(violation) == 1 with input as memberships({"metadata": {"name": "m"}, "spec": {"forProvider": {"groupIdRef": {"name": "platform-operators"}}}})
}

test_refuses_a_user_with_spec_empty_and_no_for_provider {
	count(violation) == 3 with input as user({"metadata": {"name": "u"}, "spec": {}}, "CREATE")
}

test_refuses_a_user_with_no_spec_at_all {
	count(violation) == 3 with input as user({"metadata": {"name": "u"}}, "CREATE")
}

test_refuses_a_user_whose_for_provider_is_null {
	count(violation) == 2 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": null, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_whose_for_provider_is_an_empty_object {
	count(violation) == 2 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_with_only_an_init_provider {
	count(violation) == 4 with input as user({"metadata": {"name": "u"}, "spec": {"initProvider": {"realmId": "platform", "username": "kore-signin-test-proof"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_memberships_with_no_spec_at_all {
	count(violation) == 1 with input as memberships({"metadata": {"name": "m"}})
}

test_refuses_a_user_with_a_generate_name_only_and_no_realm {
	count(violation) == 1 with input as user({"metadata": {"generateName": "signin-"}, "spec": {"forProvider": {"username": "kore-signin-test-proof"}, "providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"}}}, "CREATE")
}

test_refuses_a_user_with_no_provider_config_ref {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"}}}, "CREATE")
}

provider_groups := ["system:serviceaccounts:crossplane-system", "system:authenticated"]

other_groups := ["system:serviceaccounts:kore-signin-test", "system:authenticated"]

ext_name(value) := {"crossplane.io/external-name": value}

user_update(obj, old, groups) := {
	"review": {
		"kind": {"group": "user.keycloak.m.crossplane.io", "kind": "User"},
		"operation": "UPDATE",
		"object": obj,
		"oldObject": old,
		"userInfo": {"groups": groups},
	},
	"parameters": params,
}

base_with_annotations(annotations) := {
	"metadata": {"name": "signin-check-proof", "annotations": annotations},
	"spec": {
		"forProvider": {"realmId": "platform", "username": "kore-signin-test-proof"},
		"providerConfigRef": {"kind": "ClusterProviderConfig", "name": "keycloak"},
	},
}

test_allows_the_provider_to_write_the_external_name_on_update {
	count(violation) == 0 with input as user_update(base_with_annotations(ext_name("3fe26553-id")), base_with_annotations({}), provider_groups)
}

test_refuses_another_requester_that_sets_the_external_name_on_update {
	count(violation) == 1 with input as user_update(base_with_annotations(ext_name("3fe26553-id")), base_with_annotations({}), other_groups)
}

test_refuses_another_requester_that_changes_the_external_name_on_update {
	count(violation) == 1 with input as user_update(base_with_annotations(ext_name("other-id")), base_with_annotations(ext_name("3fe26553-id")), other_groups)
}

test_allows_another_requester_that_updates_a_label_and_leaves_the_external_name_the_same {
	count(violation) == 0 with input as user_update(
		{"metadata": {"name": "signin-check-proof", "labels": {"team": "x"}, "annotations": ext_name("3fe26553-id")}, "spec": base_with_annotations({}).spec},
		base_with_annotations(ext_name("3fe26553-id")),
		other_groups,
	)
}

test_an_audit_with_no_operation_and_no_user_info_gives_no_violation {
	count(violation) == 0 with input as {
		"review": {"kind": {"group": "user.keycloak.m.crossplane.io", "kind": "User"}, "object": base_with_annotations(ext_name("3fe26553-id"))},
		"parameters": params,
	}
}
