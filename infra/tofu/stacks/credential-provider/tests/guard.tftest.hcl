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
  suborgs       = ["alpha-1"]
  vault_address = "https://openbao.kore-nonprod.example.invalid"
}

run "accepts_the_target_that_reports_kore_nonprod" {
  command = plan

  assert {
    condition     = data.http.target.status_code == 200
    error_message = "The guard must read the health endpoint of the target it applies to."
  }
}

run "refuses_a_target_that_reports_another_name" {
  command = plan

  override_data {
    target = data.http.target
    values = {
      status_code   = 200
      response_body = "{\"cluster_name\":\"prod-openbao\",\"cluster_id\":\"9z8y-made-up\"}"
    }
  }

  expect_failures = [data.http.target]
}

run "refuses_a_target_that_reports_no_name" {
  command = plan

  override_data {
    target = data.http.target
    values = {
      status_code   = 200
      response_body = "{\"cluster_id\":\"9z8y-made-up\"}"
    }
  }

  expect_failures = [data.http.target]
}

run "refuses_a_target_that_answers_without_json" {
  command = plan

  override_data {
    target = data.http.target
    values = {
      status_code   = 200
      response_body = "<html>not openbao</html>"
    }
  }

  expect_failures = [data.http.target]
}
