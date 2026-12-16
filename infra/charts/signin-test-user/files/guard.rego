package koresigninuserguard

violation[{"msg": msg}] {
	input.review.kind.group == "user.keycloak.m.crossplane.io"
	input.review.kind.kind == "User"
	realm := input.review.object.spec.forProvider.realmIdRef.name
	realm != input.parameters.realm
	msg := sprintf("User %s names realm %q. This namespace allows only the test realm %q: set spec.forProvider.realmIdRef.name to %q.", [input.review.object.metadata.name, realm, input.parameters.realm, input.parameters.realm])
}

violation[{"msg": msg}] {
	input.review.kind.group == "user.keycloak.m.crossplane.io"
	input.review.kind.kind == "User"
	not input.review.object.spec.forProvider.realmIdRef.name
	msg := sprintf("User %s names no realm. Set spec.forProvider.realmIdRef.name to %q, the only realm this namespace allows.", [input.review.object.metadata.name, input.parameters.realm])
}

violation[{"msg": msg}] {
	input.review.kind.group == "user.keycloak.m.crossplane.io"
	input.review.kind.kind == "User"
	realmId := input.review.object.spec.forProvider.realmId
	msg := sprintf("User %s sets realmId %q. Remove realmId and set spec.forProvider.realmIdRef.name to %q instead.", [input.review.object.metadata.name, realmId, input.parameters.realm])
}

violation[{"msg": msg}] {
	input.review.kind.group == "group.keycloak.m.crossplane.io"
	input.review.kind.kind == "Memberships"
	group := input.review.object.spec.forProvider.groupIdRef.name
	denied := input.parameters.deniedGroups[_]
	group == denied
	msg := sprintf("Memberships %s names admin group %q, which this namespace refuses. Remove the group reference or use a non-admin group.", [input.review.object.metadata.name, group])
}

violation[{"msg": msg}] {
	input.review.kind.group == "group.keycloak.m.crossplane.io"
	input.review.kind.kind == "Memberships"
	not input.review.object.spec.forProvider.groupIdRef.name
	msg := sprintf("Memberships %s names no group. Set spec.forProvider.groupIdRef.name to a non-admin group.", [input.review.object.metadata.name])
}
