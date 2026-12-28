mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  suborgs                   = ["canary", "factory", "keycloak", "lanes--nonprod"]
  vault_address             = "https://openbao.kore-nonprod.example.invalid"
  service_account_name      = "secrets-api"
  service_account_namespace = "kore-secrets-api"
}

run "credentials_policy_writes_and_removes_only_the_worker_credentials_of_its_suborg" {
  command = plan

  assert {
    condition     = vault_policy.secrets_api_credentials["canary"].policy == "path \"secret/data/kore-workers/canary/*\" {\n  capabilities = [\"create\", \"update\"]\n}\npath \"secret/metadata/kore-workers/canary/\" {\n  capabilities = [\"list\"]\n}\npath \"secret/metadata/kore-workers/canary/*\" {\n  capabilities = [\"delete\"]\n}\npath \"secret/delete/kore-workers/canary/*\" {\n  capabilities = [\"update\"]\n}\npath \"secret/undelete/kore-workers/canary/*\" {\n  capabilities = [\"update\"]\n}\n"
    error_message = "The credentials policy of suborg canary must allow create and update below secret/data/kore-workers/canary/, list on its folder, delete on its metadata, and update on its soft-delete and undelete paths. Nothing else."
  }
}

run "no_credentials_policy_grants_a_read" {
  command = plan

  assert {
    condition     = !strcontains(vault_policy.secrets_api_credentials["canary"].policy, "\"read\"")
    error_message = "No credentials policy may grant read. A value is never read back through the API."
  }
}

run "each_suborg_gets_a_credentials_role_in_the_real_value_audience" {
  command = plan

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api_credentials) == 4
    error_message = "Each suborg of the suborgs list must get one credentials role."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api_credentials["canary"].role_name == "secrets-api-credentials-canary"
    error_message = "The credentials role must be named secrets-api-credentials-<suborg>."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api_credentials["canary"].audience == "openbao-real-values"
    error_message = "The credentials role must accept the audience openbao-real-values, so that no token of the API's own audience can use it."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api_credentials["canary"].token_ttl == 60 && vault_kubernetes_auth_backend_role.secrets_api_credentials["canary"].token_max_ttl == 60 && vault_kubernetes_auth_backend_role.secrets_api_credentials["canary"].token_no_default_policy == true
    error_message = "The credentials role must issue tokens that live 60 seconds at most and carry no default policy."
  }

  assert {
    condition     = contains(vault_kubernetes_auth_backend_role.secrets_api_credentials["canary"].token_policies, "secrets-api-credentials-canary") && length(vault_kubernetes_auth_backend_role.secrets_api_credentials["canary"].token_policies) == 1
    error_message = "The credentials role must give its token its own policy alone."
  }

  assert {
    condition     = contains(vault_kubernetes_auth_backend_role.secrets_api_credentials["canary"].bound_service_account_names, "secrets-api") && contains(vault_kubernetes_auth_backend_role.secrets_api_credentials["canary"].bound_service_account_namespaces, "kore-secrets-api")
    error_message = "The credentials role must bind the same ServiceAccount, in the same namespace, as the service roles."
  }
}

run "removing_a_suborg_removes_its_credentials_role" {
  command = plan

  variables {
    suborgs = ["canary"]
  }

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api_credentials) == 1 && length(vault_policy.secrets_api_credentials) == 1
    error_message = "A suborg left off the suborgs list must lose its credentials role and policy."
  }
}
