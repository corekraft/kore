variables {
  vault_address         = "http://127.0.0.1:18630"
  expected_cluster_name = "kore-nonprod"
  kubernetes_ca_cert    = "example-ca-certificate"
}

run "policy_gives_each_caller_read_below_its_own_namespace" {
  command = plan

  override_resource {
    target = vault_auth_backend.kubernetes
    values = {
      accessor = "auth_kubernetes_0a1b2c"
    }
  }

  assert {
    condition     = vault_policy.kore_suborgs.policy == "path \"kore-suborgs/data/{{identity.entity.aliases.auth_kubernetes_0a1b2c.metadata.service_account_namespace}}/*\" {\n  capabilities = [\"read\"]\n}\n\npath \"auth/token/lookup-self\" {\n  capabilities = [\"read\"]\n}\n\npath \"auth/token/revoke-self\" {\n  capabilities = [\"update\"]\n}\n"
    error_message = "The kore-suborgs policy must give one read path, below the namespace of the calling ServiceAccount, plus the token self rights that External Secrets calls, and no other capability."
  }
}

run "role_binds_the_reader_and_gives_only_the_templated_policy" {
  command = plan

  override_resource {
    target = vault_auth_backend.kubernetes
    values = {
      accessor = "auth_kubernetes_0a1b2c"
    }
  }

  assert {
    condition     = vault_mount.suborgs.path == "kore-suborgs" && vault_mount.suborgs.options["version"] == "2" && contains(vault_kubernetes_auth_backend_role.kore_suborgs.bound_service_account_names, "kore-secret-reader") && contains(vault_kubernetes_auth_backend_role.kore_suborgs.bound_service_account_namespaces, "*") && length(vault_kubernetes_auth_backend_role.kore_suborgs.token_policies) == 1
    error_message = "The kore-suborgs mount must sit at kore-suborgs/ as KV version 2, and the kore-suborgs role must bind the kore-secret-reader ServiceAccount in every namespace with the kore-suborgs policy alone."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.kore_suborgs.audience == "openbao" && vault_kubernetes_auth_backend_role.kore_suborgs.token_no_default_policy == true && vault_kubernetes_auth_backend_role.kore_suborgs.token_ttl == 60 && vault_kubernetes_auth_backend_role.kore_suborgs.token_max_ttl == 60
    error_message = "The kore-suborgs role must accept the audience openbao, give no default policy, and issue tokens that live 60 seconds."
  }
}
