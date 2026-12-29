mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  suborgs       = ["alpha-1"]
  vault_address = "https://openbao.kore-nonprod.example.invalid"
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

run "accepts_kore_local_when_the_target_reports_it" {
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
}

run "accepts_kore_nonprod_when_the_target_reports_it" {
  command = apply

  variables {
    expected_cluster_name = "kore-nonprod"
  }
}

run "refuses_kore_local_when_the_target_reports_nonprod" {
  command = apply

  variables {
    expected_cluster_name = "kore-local"
  }

  expect_failures = [data.vault_generic_secret.target]
}
