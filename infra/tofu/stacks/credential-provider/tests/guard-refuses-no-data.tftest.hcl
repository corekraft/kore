mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  suborgs               = ["alpha-1"]
  vault_address         = "https://openbao.kore-nonprod.example.invalid"
  expected_cluster_name = "kore-nonprod"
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
