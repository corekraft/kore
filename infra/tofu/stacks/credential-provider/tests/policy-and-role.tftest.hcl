mock_provider "vault" {}

mock_provider "http" {
  mock_data "http" {
    defaults = {
      status_code   = 200
      response_body = "{\"cluster_name\":\"kore-nonprod\",\"cluster_id\":\"0a1b2c3d-made-up\"}"
    }
  }
}

variables {
  suborgs       = ["alpha-1", "beta"]
  vault_address = "https://openbao.kore-nonprod.example.invalid"
}

run "one_read_path_per_suborg" {
  command = plan

  assert {
    condition     = vault_policy.credential_provider.policy == "path \"secret/data/kore-workers/alpha-1/+\" {\n  capabilities = [\"read\"]\n}\npath \"secret/data/kore-workers/beta/+\" {\n  capabilities = [\"read\"]\n}\n"
    error_message = "The policy must give each suborg one path below kore-workers with the read capability only."
  }
}

run "removing_a_suborg_drops_only_its_path" {
  command = plan

  variables {
    suborgs = ["alpha-1"]
  }

  assert {
    condition     = vault_policy.credential_provider.policy == "path \"secret/data/kore-workers/alpha-1/+\" {\n  capabilities = [\"read\"]\n}\n"
    error_message = "Removing a suborg from the list must drop its read path and keep the others."
  }
}

run "empty_list_renders_a_deny_rule_and_no_read_path" {
  command = plan

  variables {
    suborgs = []
  }

  assert {
    condition     = vault_policy.credential_provider.policy == "path \"secret/data/kore-workers/*\" {\n  capabilities = [\"deny\"]\n}\n"
    error_message = "An empty suborg list must render one deny rule below kore-workers and no read path, so that OpenBao accepts the policy and every read is refused."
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
