package koresigninuserguard

violation[{"msg": msg}] {
	input.review.kind.group == "user.keycloak.m.crossplane.io"
	input.review.kind.kind == "User"
	not input.review.object.spec.forProvider.realmId == input.parameters.realm
	msg := sprintf("User %s does not name the realm %q. Set spec.forProvider.realmId to %q, the only realm this namespace allows.", [input.review.object.metadata.name, input.parameters.realm, input.parameters.realm])
}

violation[{"msg": msg}] {
	input.review.kind.group == "user.keycloak.m.crossplane.io"
	input.review.kind.kind == "User"
	input.review.object.spec.forProvider.realmIdRef
	msg := sprintf("User %s sets realmIdRef. Remove it: a realmIdRef resolves only inside this namespace, so set spec.forProvider.realmId to %q instead.", [input.review.object.metadata.name, input.parameters.realm])
}

violation[{"msg": msg}] {
	input.review.kind.group == "group.keycloak.m.crossplane.io"
	input.review.kind.kind == "Memberships"
	msg := sprintf("Memberships %s is refused in this namespace. The sign-in test user takes no groups, so remove the Memberships object.", [input.review.object.metadata.name])
}
