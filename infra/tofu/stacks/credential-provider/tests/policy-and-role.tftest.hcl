mock_provider "vault" {}

variables {
  suborgs = ["alpha-1", "beta"]
}

run "one_read_path_per_suborg" {
  command = plan

  assert {
    condition     = vault_policy.credential_provider.policy == "path \"secret/data/kore-workers/alpha-1/+\" {\n  capabilities = [\"read\"]\n}\npath \"secret/data/kore-workers/beta/+\" {\n  capabilities = [\"read\"]\n}\n"
    error_message = "The policy must give each suborg one path below kore-workers with the read capability only."
  }
}

run "no_path_for_empty_list" {
  command = plan

  variables {
    suborgs = []
  }

  assert {
    condition     = vault_policy.credential_provider.policy == ""
    error_message = "An empty suborg list must render no path at all."
  }
}

run "refuses_a_slash" {
  command = plan

  variables {
    suborgs = ["kore-workers/alpha"]
  }

  expect_failures = [var.suborgs]
}

run "refuses_a_star" {
  command = plan

  variables {
    suborgs = ["*"]
  }

  expect_failures = [var.suborgs]
}

run "binds_service_account_and_audience" {
  command = plan

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.credential_provider.bound_service_account_names) == 1 && contains(vault_kubernetes_auth_backend_role.credential_provider.bound_service_account_names, "credential-provider")
    error_message = "The role must bind only the credential-provider ServiceAccount."
  }

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.credential_provider.bound_service_account_namespaces) == 1 && contains(vault_kubernetes_auth_backend_role.credential_provider.bound_service_account_namespaces, "kore-credential-provider")
    error_message = "The role must bind the kore-credential-provider namespace only."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.credential_provider.audience == "openbao"
    error_message = "The role must accept the openbao audience."
  }
}

run "token_limits" {
  command = plan

  assert {
    condition     = vault_kubernetes_auth_backend_role.credential_provider.token_ttl == 60 && vault_kubernetes_auth_backend_role.credential_provider.token_max_ttl == 60
    error_message = "The role's tokens must live 60 seconds, with the same maximum."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.credential_provider.token_num_uses == 1 && vault_kubernetes_auth_backend_role.credential_provider.token_no_default_policy == true
    error_message = "The role's tokens must work for one use and carry no default policy."
  }

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.credential_provider.token_policies) == 1 && contains(vault_kubernetes_auth_backend_role.credential_provider.token_policies, vault_policy.credential_provider.name)
    error_message = "The role's tokens must carry exactly the credential provider's policy, and no other."
  }
}
