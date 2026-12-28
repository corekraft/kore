variable "vault_address" {
  type        = string
  description = "The address of the OpenBao server that this stack configures. The stack reads the name that OpenBao reports about itself, and it applies only when that name is kore-nonprod. The address alone does not decide the target. There is no default, so a run names its target."
}

variable "suborgs" {
  type        = list(string)
  description = "The suborgs of the secrets API. Each entry gets four roles and four policies, each policy named like its role: secrets-api-<suborg>, the service role; secrets-api-removal-<suborg>, the removal role, which is the only role that deletes a service secret for good; secrets-api-credentials-<suborg>, the credentials role; and secrets-api-workers-<suborg>, the workers role. Removing an entry removes all four roles and all four policies of that entry. The list has no default, so a run without it refuses."

  validation {
    condition     = alltrue([for suborg in var.suborgs : can(regex("^[a-z0-9-]+$", suborg))])
    error_message = "Each suborg must hold only lowercase letters, digits and hyphens, such as acme or beta-2. A capital letter, an underscore, a dot, a slash or any other character is refused. Change the entry in the suborgs list."
  }

  validation {
    condition     = alltrue([for suborg in var.suborgs : !startswith(suborg, "kore-")])
    error_message = "A suborg name must not start with kore-, because that prefix is reserved for the platform's own namespaces. Rename the entry in the suborgs list that starts with kore-."
  }

  validation {
    condition     = alltrue([for suborg in var.suborgs : !startswith(suborg, "removal-") && !startswith(suborg, "credentials-") && !startswith(suborg, "workers-") && suborg != "any-suborg"])
    error_message = "A suborg name must not begin with removal-, credentials- or workers-, and it must not be any-suborg. Each of removal-, credentials- and workers- is part of a role name of this stack, such as secrets-api-workers-<suborg>. This stack keeps any-suborg for one of its roles. Rename the entry in the suborgs list that uses the reserved name."
  }

  validation {
    condition     = alltrue([for suborg in var.suborgs : length(suborg) <= 51])
    error_message = "A suborg name must be at most 51 characters, the cap on suborg names. Shorten the entry in the suborgs list that is longer."
  }
}

variable "service_account_name" {
  type        = string
  description = "The name of the ServiceAccount of the secrets API. Each role binds this ServiceAccount alone. There is no default, so a run names it."

  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$", var.service_account_name))
    error_message = "The ServiceAccount name must be one DNS label: lowercase letters, digits and hyphens, at most 63 characters. Change service_account_name."
  }
}

variable "service_account_namespace" {
  type        = string
  description = "The namespace of the ServiceAccount of the secrets API. Each role binds that namespace alone. There is no default, so a run names it."

  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$", var.service_account_namespace))
    error_message = "The namespace must be one DNS label: lowercase letters, digits and hyphens, at most 63 characters. Change service_account_namespace."
  }
}
