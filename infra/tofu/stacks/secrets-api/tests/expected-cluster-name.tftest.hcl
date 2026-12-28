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

run "refuses_a_name_that_is_prod" {
  command = plan

  variables {
    expected_cluster_name = "kore-prod"
  }

  expect_failures = [var.expected_cluster_name]
}

run "refuses_a_name_that_is_vps" {
  command = plan

  variables {
    expected_cluster_name = "kore-vps"
  }

  expect_failures = [var.expected_cluster_name]
}

run "refuses_an_empty_name" {
  command = plan

  variables {
    expected_cluster_name = ""
  }

  expect_failures = [var.expected_cluster_name]
}

run "refuses_a_name_that_is_not_one_of_the_two" {
  command = plan

  variables {
    expected_cluster_name = "kore-other"
  }

  expect_failures = [var.expected_cluster_name]
}

run "accepts_a_name_of_kore_local" {
  command = plan

  variables {
    expected_cluster_name = "kore-local"
  }

  assert {
    condition     = length(vault_policy.secrets_api) == 1
    error_message = "The name kore-local must pass the validation of expected_cluster_name."
  }
}

run "accepts_a_name_of_kore_nonprod" {
  command = plan

  variables {
    expected_cluster_name = "kore-nonprod"
  }

  assert {
    condition     = length(vault_policy.secrets_api) == 1
    error_message = "The name kore-nonprod must pass the validation of expected_cluster_name."
  }
}
