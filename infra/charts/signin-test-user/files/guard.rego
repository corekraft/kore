package koresigninuserguard

object_name := object.get(input.review.object.metadata, "name", object.get(input.review.object.metadata, "generateName", "(no name)"))

config_name := object.get(input.review.object, ["spec", "providerConfigRef", "name"], "(no provider config)")

is_user {
	input.review.kind.group == "user.keycloak.m.crossplane.io"
	input.review.kind.kind == "User"
}

violation[{"msg": msg}] {
	is_user
	not input.review.object.spec.forProvider.realmId == input.parameters.realm
	msg := sprintf("User %s does not name the realm %q. Set spec.forProvider.realmId to %q, the only realm this namespace allows.", [object_name, input.parameters.realm, input.parameters.realm])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.forProvider.realmIdRef
	msg := sprintf("User %s sets realmIdRef. Remove it: a realmIdRef resolves only inside this namespace, so set spec.forProvider.realmId to %q instead.", [object_name, input.parameters.realm])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.forProvider.import
	msg := sprintf("User %s sets import. An import adopts a user that already exists, so remove it.", [object_name])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.initProvider.import
	msg := sprintf("User %s sets import in initProvider. An import adopts a user that already exists, so remove it.", [object_name])
}

violation[{"msg": msg}] {
	is_user
	not input.review.object.spec.forProvider.username
	msg := sprintf("User %s names no username. Set spec.forProvider.username to a name that starts with %q.", [object_name, input.parameters.usernamePrefix])
}

violation[{"msg": msg}] {
	is_user
	username := input.review.object.spec.forProvider.username
	not startswith(username, input.parameters.usernamePrefix)
	msg := sprintf("User %s names the username %q. A username must start with %q, so no real user can be taken over.", [object_name, username, input.parameters.usernamePrefix])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.initProvider.realmId
	msg := sprintf("User %s sets realmId in initProvider. Remove it: the realm is set in forProvider.realmId to %q.", [object_name, input.parameters.realm])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.initProvider.realmIdRef
	msg := sprintf("User %s sets realmIdRef in initProvider. Remove it: the realm is set in forProvider.realmId to %q.", [object_name, input.parameters.realm])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.initProvider.username
	msg := sprintf("User %s sets username in initProvider. Remove it: the username is set in forProvider.username.", [object_name])
}

violation[{"msg": msg}] {
	is_user
	input.review.operation == "CREATE"
	input.review.object.metadata.annotations["crossplane.io/external-name"]
	msg := sprintf("User %s sets the crossplane.io/external-name annotation on create. The provider writes that annotation after it creates the user, so remove it from the manifest.", [object_name])
}

violation[{"msg": msg}] {
	is_user
	input.review.object.spec.managementPolicies
	input.review.object.spec.managementPolicies != ["*"]
	msg := sprintf("User %s sets managementPolicies to other than the default. Remove the field so the provider keeps its default policy.", [object_name])
}

violation[{"msg": msg}] {
	is_user
	not config_name == input.parameters.providerConfig
	msg := sprintf("User %s uses the provider config %q. Use the chart's provider config %q.", [object_name, config_name, input.parameters.providerConfig])
}

violation[{"msg": msg}] {
	input.review.kind.group == "group.keycloak.m.crossplane.io"
	input.review.kind.kind == "Memberships"
	msg := sprintf("Memberships %s is refused in this namespace. The sign-in test user takes no groups, so remove the Memberships object.", [object_name])
}

provider_requester {
	"system:serviceaccounts:crossplane-system" == input.review.userInfo.groups[_]
}

violation[{"msg": msg}] {
	is_user
	input.review.operation == "UPDATE"
	new := object.get(input.review.object, ["metadata", "annotations", "crossplane.io/external-name"], "")
	old := object.get(input.review.oldObject, ["metadata", "annotations", "crossplane.io/external-name"], "")
	new != old
	not provider_requester
	msg := sprintf("User %s changes the crossplane.io/external-name annotation. Only the provider's service account in crossplane-system writes it, after it creates the user, so remove the change.", [object_name])
}
