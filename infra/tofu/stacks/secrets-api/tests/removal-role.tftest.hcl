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

run "removal_policy_deletes_the_metadata_of_its_suborg_and_nothing_else" {
  command = plan

  assert {
    condition     = vault_policy.secrets_api_removal["canary"].policy == "path \"kore-suborgs/metadata/canary/*\" {\n  capabilities = [\"delete\"]\n}\n"
    error_message = "The removal policy of suborg canary must allow delete on kore-suborgs/metadata/canary/* and nothing else."
  }
}

run "no_removal_policy_grants_a_read" {
  command = plan

  assert {
    condition     = !strcontains(vault_policy.secrets_api_removal["canary"].policy, "\"read\"")
    error_message = "No removal policy may grant read. A value is never read back through the API."
  }
}

run "each_suborg_gets_a_removal_role_in_the_real_value_audience" {
  command = plan

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api_removal) == 4
    error_message = "Each suborg of the suborgs list must get one removal role."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api_removal["canary"].role_name == "secrets-api-removal-canary"
    error_message = "The removal role must be named secrets-api-removal-<suborg>."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api_removal["canary"].audience == "openbao-real-values"
    error_message = "The removal role must accept the audience openbao-real-values, so that no token of the API's own audience can use it."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api_removal["canary"].token_ttl == 60 && vault_kubernetes_auth_backend_role.secrets_api_removal["canary"].token_max_ttl == 60 && vault_kubernetes_auth_backend_role.secrets_api_removal["canary"].token_no_default_policy == true
    error_message = "The removal role must issue tokens that live 60 seconds at most and carry no default policy."
  }

  assert {
    condition     = contains(vault_kubernetes_auth_backend_role.secrets_api_removal["canary"].token_policies, "secrets-api-removal-canary") && length(vault_kubernetes_auth_backend_role.secrets_api_removal["canary"].token_policies) == 1
    error_message = "The removal role must give its token its own policy alone."
  }

  assert {
    condition     = contains(vault_kubernetes_auth_backend_role.secrets_api_removal["canary"].bound_service_account_names, "secrets-api") && contains(vault_kubernetes_auth_backend_role.secrets_api_removal["canary"].bound_service_account_namespaces, "kore-secrets-api")
    error_message = "The removal role must bind the same ServiceAccount, in the same namespace, as the service roles."
  }
}

run "removing_a_suborg_removes_its_removal_role" {
  command = plan

  variables {
    suborgs = ["canary"]
  }

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api_removal) == 1 && length(vault_policy.secrets_api_removal) == 1
    error_message = "A suborg left off the suborgs list must lose its removal role and policy."
  }
}
