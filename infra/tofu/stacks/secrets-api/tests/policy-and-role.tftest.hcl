mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  suborgs                   = ["acme", "beta-2"]
  vault_address             = "https://openbao.kore-nonprod.example.invalid"
  service_account_name      = "secrets-api"
  service_account_namespace = "kore-secrets-api"
}

run "each_suborg_gets_one_policy_with_write_list_read_and_soft_delete_but_no_metadata_delete" {
  command = plan

  assert {
    condition     = vault_policy.secrets_api["acme"].policy == "path \"kore-suborgs/data/acme/*\" {\n  capabilities = [\"create\", \"update\"]\n}\npath \"kore-suborgs/metadata/acme/\" {\n  capabilities = [\"list\"]\n}\npath \"kore-suborgs/metadata/acme/*\" {\n  capabilities = [\"read\", \"list\"]\n}\npath \"kore-suborgs/delete/acme/*\" {\n  capabilities = [\"update\"]\n}\npath \"kore-suborgs/undelete/acme/*\" {\n  capabilities = [\"update\"]\n}\n"
    error_message = "The policy of suborg acme must allow create and update below kore-suborgs/data/acme/, list on the folder kore-suborgs/metadata/acme/, read and list below kore-suborgs/metadata/acme/, and update on the soft-delete paths. It must not hold delete on any metadata path."
  }

  assert {
    condition     = vault_policy.secrets_api["beta-2"].policy == "path \"kore-suborgs/data/beta-2/*\" {\n  capabilities = [\"create\", \"update\"]\n}\npath \"kore-suborgs/metadata/beta-2/\" {\n  capabilities = [\"list\"]\n}\npath \"kore-suborgs/metadata/beta-2/*\" {\n  capabilities = [\"read\", \"list\"]\n}\npath \"kore-suborgs/delete/beta-2/*\" {\n  capabilities = [\"update\"]\n}\npath \"kore-suborgs/undelete/beta-2/*\" {\n  capabilities = [\"update\"]\n}\n"
    error_message = "The policy of suborg beta-2 must hold only the paths of beta-2, with the same capabilities as acme."
  }
}

run "the_service_policy_holds_no_delete_capability" {
  command = plan

  assert {
    condition     = !strcontains(vault_policy.secrets_api["acme"].policy, "\"delete\"") && !strcontains(vault_policy.secrets_api["beta-2"].policy, "\"delete\"")
    error_message = "The service policy must hold no delete capability. Removing a secret's versions needs the removal role, which has its own audience."
  }
}

run "the_list_call_can_read_the_folder_itself" {
  command = plan

  assert {
    condition     = strcontains(vault_policy.secrets_api["acme"].policy, "path \"kore-suborgs/metadata/acme/\" {\n  capabilities = [\"list\"]\n}\n")
    error_message = "The policy of suborg acme must grant list on the folder kore-suborgs/metadata/acme/ itself. The store lists a suborg through that folder, so without this grant a suborg cannot be listed."
  }
}

run "no_policy_grants_a_read_of_a_value" {
  command = plan

  assert {
    condition     = !strcontains(vault_policy.secrets_api["acme"].policy, "kore-suborgs/data/acme/*\" {\n  capabilities = [\"read\"") && !strcontains(vault_policy.secrets_api["beta-2"].policy, "kore-suborgs/data/beta-2/*\" {\n  capabilities = [\"read\"")
    error_message = "No suborg policy may allow read on kore-suborgs/data/. A value is never read back through the API, so the data path takes create and update only."
  }
}

run "each_suborg_gets_a_role_named_for_it_with_a_60_second_token_and_no_default_policy" {
  command = plan

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api["acme"].role_name == "secrets-api-acme" && vault_kubernetes_auth_backend_role.secrets_api["beta-2"].role_name == "secrets-api-beta-2"
    error_message = "Each suborg must have one role named secrets-api-<suborg>, such as secrets-api-acme."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api["acme"].backend == "kubernetes" && vault_kubernetes_auth_backend_role.secrets_api["acme"].audience == "openbao"
    error_message = "The role must sit on the kubernetes auth mount and accept the audience openbao."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api["acme"].token_ttl == 60 && vault_kubernetes_auth_backend_role.secrets_api["acme"].token_max_ttl == 60 && vault_kubernetes_auth_backend_role.secrets_api["acme"].token_no_default_policy == true
    error_message = "The role must issue tokens that live 60 seconds at most and carry no default policy."
  }

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api["acme"].token_policies) == 1 && contains(vault_kubernetes_auth_backend_role.secrets_api["acme"].token_policies, "secrets-api-acme") && length(vault_kubernetes_auth_backend_role.secrets_api["beta-2"].token_policies) == 1 && contains(vault_kubernetes_auth_backend_role.secrets_api["beta-2"].token_policies, "secrets-api-beta-2")
    error_message = "Each role must give the token its own suborg policy alone, so a login for acme holds no path of beta-2."
  }

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api["acme"].bound_service_account_names) == 1 && contains(vault_kubernetes_auth_backend_role.secrets_api["acme"].bound_service_account_names, "secrets-api") && length(vault_kubernetes_auth_backend_role.secrets_api["acme"].bound_service_account_namespaces) == 1 && contains(vault_kubernetes_auth_backend_role.secrets_api["acme"].bound_service_account_namespaces, "kore-secrets-api")
    error_message = "Each role must bind the ServiceAccount named by service_account_name in the namespace named by service_account_namespace, and no other."
  }
}

run "removing_a_suborg_removes_its_role_and_policy" {
  command = plan

  variables {
    suborgs = ["acme"]
  }

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api) == 1 && contains(keys(vault_kubernetes_auth_backend_role.secrets_api), "acme")
    error_message = "A list with one suborg must give one role. A suborg left off the list must lose its role."
  }

  assert {
    condition     = length(vault_policy.secrets_api) == 1 && contains(keys(vault_policy.secrets_api), "acme")
    error_message = "A list with one suborg must give one policy. A suborg left off the list must lose its policy."
  }
}

run "refuses_a_suborg_name_with_an_uppercase_letter" {
  command = plan

  variables {
    suborgs = ["Acme"]
  }

  expect_failures = [var.suborgs]
}

run "refuses_a_suborg_name_with_an_underscore" {
  command = plan

  variables {
    suborgs = ["acme_billing"]
  }

  expect_failures = [var.suborgs]
}

run "refuses_a_suborg_name_with_a_slash" {
  command = plan

  variables {
    suborgs = ["acme/billing"]
  }

  expect_failures = [var.suborgs]
}

run "refuses_a_suborg_name_that_starts_with_kore" {
  command = plan

  variables {
    suborgs = ["kore-acme"]
  }

  expect_failures = [var.suborgs]
}

run "refuses_a_suborg_name_of_52_characters" {
  command = plan

  variables {
    suborgs = [join("", [for i in range(52) : "a"])]
  }

  expect_failures = [var.suborgs]
}

run "accepts_a_suborg_name_of_51_characters" {
  command = plan

  variables {
    suborgs = [join("", [for i in range(51) : "a"])]
  }

  assert {
    condition     = length(vault_policy.secrets_api) == 1
    error_message = "A suborg name of 51 characters must be accepted, because 51 is the longest name that the cap allows."
  }
}

run "refuses_a_suborg_name_that_begins_with_removal" {
  command = plan

  variables {
    suborgs = ["removal-acme"]
  }

  expect_failures = [var.suborgs]
}

run "refuses_a_suborg_name_that_begins_with_credentials" {
  command = plan

  variables {
    suborgs = ["credentials-acme"]
  }

  expect_failures = [var.suborgs]
}

run "refuses_a_suborg_name_that_begins_with_workers" {
  command = plan

  variables {
    suborgs = ["workers-acme"]
  }

  expect_failures = [var.suborgs]
}

run "refuses_the_suborg_name_any_suborg" {
  command = plan

  variables {
    suborgs = ["any-suborg"]
  }

  expect_failures = [var.suborgs]
}

run "accepts_the_suborg_names_removal_and_workers2" {
  command = plan

  variables {
    suborgs = ["removal", "workers2"]
  }

  assert {
    condition     = length(vault_policy.secrets_api) == 2 && contains(keys(vault_policy.secrets_api), "removal") && contains(keys(vault_policy.secrets_api), "workers2")
    error_message = "The suborg names removal and workers2 must be accepted, because neither begins with a reserved word of the role names."
  }
}
