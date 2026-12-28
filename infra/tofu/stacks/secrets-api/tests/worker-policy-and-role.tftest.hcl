mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  suborgs                   = ["canary", "factory", "keycloak", "lanes--nonprod", "platform", "agent-runtime--nonprod", "ate-system"]
  vault_address             = "https://openbao.kore-nonprod.example.invalid"
  service_account_name      = "secrets-api"
  service_account_namespace = "kore-secrets-api"
}

run "each_suborg_gets_one_worker_policy_that_creates_and_updates_only_made_up_grants" {
  command = plan

  assert {
    condition     = vault_policy.secrets_api_workers["canary"].policy == "path \"secret/data/kore-workers/canary/made-up-*\" {\n  capabilities = [\"create\", \"update\"]\n}\n"
    error_message = "The worker policy of suborg canary must allow create and update on secret/data/kore-workers/canary/made-up-*, and nothing else."
  }

  assert {
    condition     = vault_policy.secrets_api_workers["factory"].policy == "path \"secret/data/kore-workers/factory/made-up-*\" {\n  capabilities = [\"create\", \"update\"]\n}\n"
    error_message = "The worker policy of suborg factory must hold only the made-up grants of factory, with the same capabilities as canary."
  }
}

run "a_path_without_made_up_gets_no_policy_path" {
  command = plan

  assert {
    condition     = !strcontains(vault_policy.secrets_api_workers["canary"].policy, "secret/data/kore-workers/canary/*") && !strcontains(vault_policy.secrets_api_workers["canary"].policy, "secret/data/kore-workers/canary/+")
    error_message = "The worker policy of suborg canary must name no grant path without the made-up- prefix. A grant that does not start with made-up- must get permission denied from OpenBao."
  }
}

run "a_suborg_policy_names_no_path_of_another_suborg" {
  command = plan

  assert {
    condition     = !strcontains(vault_policy.secrets_api_workers["canary"].policy, "factory") && !strcontains(vault_policy.secrets_api_workers["factory"].policy, "canary")
    error_message = "The worker policy of one suborg must name no path of another suborg. A token of canary must get permission denied for factory."
  }
}

run "no_worker_policy_grants_read_list_or_delete" {
  command = plan

  assert {
    condition     = !strcontains(vault_policy.secrets_api_workers["canary"].policy, "read") && !strcontains(vault_policy.secrets_api_workers["canary"].policy, "list") && !strcontains(vault_policy.secrets_api_workers["canary"].policy, "delete")
    error_message = "The worker policy of suborg canary must not grant read, list or delete. The route answers from the write response, so it needs none of them."
  }
}

run "no_worker_policy_reaches_a_metadata_path" {
  command = plan

  assert {
    condition     = !strcontains(vault_policy.secrets_api_workers["canary"].policy, "metadata") && !strcontains(vault_policy.secrets_api_workers["factory"].policy, "metadata")
    error_message = "No worker policy may name a metadata path. The route writes data only."
  }
}

run "the_service_policies_give_no_right_below_kore_workers" {
  command = plan

  assert {
    condition     = !strcontains(vault_policy.secrets_api["canary"].policy, "kore-workers") && !strcontains(vault_policy.secrets_api["lanes--nonprod"].policy, "kore-workers")
    error_message = "The service-secret policy of a suborg must give no right below kore-workers. Only the worker-credential role does."
  }
}

run "every_suborg_of_the_list_gets_a_worker_role_and_policy" {
  command = plan

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api_workers) == 7 && length(vault_policy.secrets_api_workers) == 7 && contains(keys(vault_kubernetes_auth_backend_role.secrets_api_workers), "keycloak") && contains(keys(vault_kubernetes_auth_backend_role.secrets_api_workers), "ate-system")
    error_message = "Each suborg of the suborgs list must get one worker role and one worker policy, the same as its service role."
  }
}

run "each_suborg_gets_a_worker_role_named_for_it_bound_to_the_secrets_api_serviceaccount" {
  command = plan

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].role_name == "secrets-api-workers-canary" && vault_kubernetes_auth_backend_role.secrets_api_workers["factory"].role_name == "secrets-api-workers-factory"
    error_message = "Each suborg must have one worker role named secrets-api-workers-<suborg>, such as secrets-api-workers-canary."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].backend == "kubernetes" && vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].audience == "openbao"
    error_message = "The worker role must sit on the kubernetes auth mount and accept the audience openbao."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].token_ttl == 60 && vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].token_max_ttl == 60 && vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].token_no_default_policy == true
    error_message = "The worker role must issue tokens that live 60 seconds at most and carry no default policy."
  }

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].token_policies) == 1 && contains(vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].token_policies, "secrets-api-workers-canary") && length(vault_kubernetes_auth_backend_role.secrets_api_workers["factory"].token_policies) == 1 && contains(vault_kubernetes_auth_backend_role.secrets_api_workers["factory"].token_policies, "secrets-api-workers-factory")
    error_message = "Each worker role must give its token the worker policy of its own suborg alone, so a login for canary holds no path of factory."
  }

  assert {
    condition     = contains(vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].bound_service_account_names, "secrets-api") && contains(vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].bound_service_account_namespaces, "kore-secrets-api") && length(vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].bound_service_account_names) == 1 && length(vault_kubernetes_auth_backend_role.secrets_api_workers["canary"].bound_service_account_namespaces) == 1
    error_message = "Each worker role must bind the same ServiceAccount as the service roles, and no other."
  }
}

run "removing_a_suborg_removes_its_worker_role_and_policy" {
  command = plan

  variables {
    suborgs = ["canary"]
  }

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api_workers) == 1 && contains(keys(vault_kubernetes_auth_backend_role.secrets_api_workers), "canary")
    error_message = "A suborgs list with one suborg must give one worker role. A suborg left off the list must lose its worker role."
  }

  assert {
    condition     = length(vault_policy.secrets_api_workers) == 1 && contains(keys(vault_policy.secrets_api_workers), "canary")
    error_message = "A suborgs list with one suborg must give one worker policy. A suborg left off the list must lose its worker policy."
  }
}

run "an_empty_suborgs_list_gives_no_worker_role_or_policy" {
  command = plan

  variables {
    suborgs = []
  }

  assert {
    condition     = length(vault_kubernetes_auth_backend_role.secrets_api_workers) == 0 && length(vault_policy.secrets_api_workers) == 0
    error_message = "An empty suborgs list must give no worker role and no worker policy."
  }
}

run "accepts_the_double_hyphen_of_lanes--nonprod_as_a_suborg" {
  command = plan

  variables {
    suborgs = ["lanes--nonprod"]
  }

  assert {
    condition     = length(vault_policy.secrets_api_workers) == 1 && contains(keys(vault_policy.secrets_api_workers), "lanes--nonprod")
    error_message = "The name lanes--nonprod has two hyphens and must pass the suborg name rule."
  }
}
