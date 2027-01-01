path "secret/data/kore-signin-test/signin-test-password" {
  capabilities = ["create", "update", "read"]
}

path "secret/metadata/kore-signin-test/signin-test-password" {
  capabilities = ["delete"]
}

path "auth/token/lookup-self" {
  capabilities = ["read"]
}

path "auth/token/revoke-self" {
  capabilities = ["update"]
}
