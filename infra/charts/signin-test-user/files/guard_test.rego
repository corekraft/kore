package koresigninuserguard

params := {"realm": "platform", "deniedGroups": ["platform-operators", "admin"]}

user(obj) := {
	"review": {"kind": {"group": "user.keycloak.m.crossplane.io", "kind": "User"}, "object": obj},
	"parameters": params,
}

memberships(obj) := {
	"review": {"kind": {"group": "group.keycloak.m.crossplane.io", "kind": "Memberships"}, "object": obj},
	"parameters": params,
}

test_refuses_a_user_in_another_realm {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "master"}}})
}

test_refuses_a_user_that_names_no_realm {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {}}})
}

test_refuses_a_user_that_sets_a_realm_id_reference {
	count(violation) == 1 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform", "realmIdRef": {"name": "platform"}}}})
}

test_refuses_any_memberships_even_in_a_non_admin_group {
	count(violation) == 1 with input as memberships({"metadata": {"name": "m"}, "spec": {"forProvider": {"groupIdRef": {"name": "analysts"}}}})
}

test_refuses_a_membership_in_an_admin_group {
	count(violation) == 1 with input as memberships({"metadata": {"name": "m"}, "spec": {"forProvider": {"groupIdRef": {"name": "platform-operators"}}}})
}

test_allows_a_user_in_the_platform_realm {
	count(violation) == 0 with input as user({"metadata": {"name": "u"}, "spec": {"forProvider": {"realmId": "platform"}}})
}
