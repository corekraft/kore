terraform {
  required_version = "1.13.9"

  required_providers {
    vault = {
      source  = "hashicorp/vault"
      version = "5.14.0"
    }
    http = {
      source  = "hashicorp/http"
      version = "3.6.3"
    }
  }
}
