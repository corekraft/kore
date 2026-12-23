mock_provider "vault" {
  mock_resource "vault_auth_backend" {
    defaults = {
      accessor = "auth_kubernetes_0a1b2c"
    }
  }
}

variables {
  vault_address      = "https://openbao.kore-nonprod.example.invalid"
  kubernetes_host    = "https://kubernetes.default.svc"
  kubernetes_ca_cert = "example-ca-certificate"
}

run "policy_gives_each_caller_read_below_its_own_namespace" {
  command = plan

  assert {
    condition     = vault_policy.kore_suborgs.policy == "path \"secret/data/{{identity.entity.aliases.auth_kubernetes_0a1b2c.metadata.service_account_namespace}}/*\" {\n  capabilities = [\"read\"]\n}\n"
    error_message = "The kore-suborgs policy must give one read path, below the namespace of the calling ServiceAccount, and no other capability."
  }
}

run "role_binds_the_reader_and_gives_only_the_templated_policy" {
  command = plan

  assert {
    condition     = vault_mount.secret.path == "secret" && vault_mount.secret.options["version"] == "2" && contains(vault_kubernetes_auth_backend_role.kore_suborgs.bound_service_account_names, "suborg-reader") && contains(vault_kubernetes_auth_backend_role.kore_suborgs.bound_service_account_namespaces, "*") && length(vault_kubernetes_auth_backend_role.kore_suborgs.token_policies) == 1
    error_message = "The secret mount must sit at secret/ as KV version 2, and the kore-suborgs role must bind the suborg-reader ServiceAccount in every namespace with the kore-suborgs policy alone."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.kore_suborgs.audience == "openbao" && vault_kubernetes_auth_backend_role.kore_suborgs.token_no_default_policy == true && vault_kubernetes_auth_backend_role.kore_suborgs.token_ttl == 60 && vault_kubernetes_auth_backend_role.kore_suborgs.token_max_ttl == 60
    error_message = "The kore-suborgs role must accept the audience openbao, give no default policy, and issue tokens that live 60 seconds."
  }
}
