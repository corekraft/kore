mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  expected_cluster_name     = "kore-nonprod"
  suborgs                   = ["acme"]
  vault_address             = "https://openbao.kore-nonprod.example.invalid"
  service_account_name      = "secrets-api"
  service_account_namespace = "kore-secrets-api"
}

run "applies_to_a_target_that_reports_kore_nonprod" {
  command = apply

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api["acme"].role_name == "secrets-api-acme"
    error_message = "A target that reports kore-nonprod must receive the role of each suborg."
  }
}

run "applies_to_a_target_that_reports_kore_local_when_kore_local_is_expected" {
  command = apply

  variables {
    expected_cluster_name = "kore-local"
  }

  override_data {
    target = data.vault_generic_secret.target
    values = {
      data_json = "{\"cluster_name\":\"kore-local\"}"
    }
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.secrets_api["acme"].role_name == "secrets-api-acme"
    error_message = "A target that reports the name expected_cluster_name names, kore-local here, must receive the role of each suborg."
  }
}

run "refuses_a_target_that_reports_kore_nonprod_when_kore_local_is_expected" {
  command = apply

  variables {
    expected_cluster_name = "kore-local"
  }

  expect_failures = [data.vault_generic_secret.target]
}

run "refuses_a_target_that_reports_another_name" {
  command = apply

  override_data {
    target = data.vault_generic_secret.target
    values = {
      data_json = "{\"cluster_name\":\"kore-prod\"}"
    }
  }

  expect_failures = [data.vault_generic_secret.target]
}

run "refuses_a_target_that_reports_no_name" {
  command = apply

  override_data {
    target = data.vault_generic_secret.target
    values = {
      data_json = "{}"
    }
  }

  expect_failures = [data.vault_generic_secret.target]
}

run "refuses_a_target_that_answers_with_no_data" {
  command = apply

  override_data {
    target = data.vault_generic_secret.target
    values = {
      data_json = "null"
    }
  }

  expect_failures = [data.vault_generic_secret.target]
}
