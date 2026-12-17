package koresigninuserguard

is_user {
	input.review.kind.group == "user.keycloak.m.crossplane.io"
	input.review.kind.kind == "User"
}

violation[{"msg": msg}] {
	is_user
	not input.review.object.spec.forProvider.realmId == input.parameters.realm
	msg := sprintf("User %s does not name the realm %q. Set spec.forProvider.realmId to %q, the only realm this namespace allows.", [input.review.object.metadata.name, input.parameters.realm, input.parameters.realm])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.forProvider.realmIdRef
	msg := sprintf("User %s sets realmIdRef. Remove it: a realmIdRef resolves only inside this namespace, so set spec.forProvider.realmId to %q instead.", [input.review.object.metadata.name, input.parameters.realm])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.forProvider.import
	msg := sprintf("User %s sets import. An import adopts a user that already exists, so remove it.", [input.review.object.metadata.name])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.initProvider.import
	msg := sprintf("User %s sets import in initProvider. An import adopts a user that already exists, so remove it.", [input.review.object.metadata.name])
}

violation[{"msg": msg}] {
	is_user
	not input.review.object.spec.forProvider.username
	msg := sprintf("User %s names no username. Set spec.forProvider.username to a name that starts with %q.", [input.review.object.metadata.name, input.parameters.usernamePrefix])
}

violation[{"msg": msg}] {
	is_user
	username := input.review.object.spec.forProvider.username
	not startswith(username, input.parameters.usernamePrefix)
	msg := sprintf("User %s names the username %q. A username must start with %q, so no real user can be taken over.", [input.review.object.metadata.name, username, input.parameters.usernamePrefix])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.initProvider.realmId
	msg := sprintf("User %s sets realmId in initProvider. Remove it: the realm is set in forProvider.realmId to %q.", [input.review.object.metadata.name, input.parameters.realm])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.initProvider.realmIdRef
	msg := sprintf("User %s sets realmIdRef in initProvider. Remove it: the realm is set in forProvider.realmId to %q.", [input.review.object.metadata.name, input.parameters.realm])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.initProvider.username
	msg := sprintf("User %s sets username in initProvider. Remove it: the username is set in forProvider.username.", [input.review.object.metadata.name])
}

violation[{"msg": msg}] {
	is_user
	input.review.operation == "CREATE"
	input.review.object.metadata.annotations["crossplane.io/external-name"]
	msg := sprintf("User %s sets the crossplane.io/external-name annotation on create. The provider writes that annotation after it creates the user, so remove it from the manifest.", [input.review.object.metadata.name])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.managementPolicies
	input.review.object.spec.managementPolicies != ["*"]
	msg := sprintf("User %s sets managementPolicies to other than the default. Remove the field so the provider keeps its default policy.", [input.review.object.metadata.name])
}

violation[{"msg": msg}] {
	is_user
	not input.review.object.spec.providerConfigRef.name == input.parameters.providerConfig
	msg := sprintf("User %s uses the provider config %q. Use the chart's provider config %q.", [input.review.object.metadata.name, input.review.object.spec.providerConfigRef.name, input.parameters.providerConfig])
}

violation[{"msg": msg}] {
	input.review.kind.group == "group.keycloak.m.crossplane.io"
	input.review.kind.kind == "Memberships"
	msg := sprintf("Memberships %s is refused in this namespace. The sign-in test user takes no groups, so remove the Memberships object.", [input.review.object.metadata.name])
}
